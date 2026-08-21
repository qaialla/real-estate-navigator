// Recebe eventos de webhook da Stripe e ativa/atualiza assinaturas.
// Endpoint público (sem JWT) — a Stripe chama diretamente. Valida a assinatura
// antes de confiar em qualquer dado. Secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET.
import { createFileRoute } from "@tanstack/react-router";
import type Stripe from "stripe";

export const Route = createFileRoute("/api/public/stripe-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const signature = request.headers.get("stripe-signature");
        const body = await request.text();

        const StripeCtor = (await import("stripe")).default;
        const stripe = new StripeCtor(process.env["STRIPE_SECRET_KEY"]!, {
          apiVersion: "2025-08-27.basil" as never,
        });
        const webhookSecret = process.env["STRIPE_WEBHOOK_SECRET"]!;

        let event: Stripe.Event;
        try {
          event = await stripe.webhooks.constructEventAsync(body, signature ?? "", webhookSecret);
        } catch (err) {
          console.error("Webhook signature verification failed:", err);
          return new Response("Invalid signature", { status: 400 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        async function activateSubscription(session: Stripe.Checkout.Session) {
          const periodStart = new Date();
          const periodEnd = new Date(periodStart);
          periodEnd.setFullYear(periodEnd.getFullYear() + 1);

          const paymentMethod =
            session.payment_method_types?.includes("pix") && session.payment_status === "paid"
              ? (session.payment_method_types[0] ?? "card")
              : "card";

          const { data: updated } = await supabaseAdmin
            .from("subscriptions")
            .update({
              status: "active",
              payment_method: paymentMethod,
              amount_paid_cents: session.amount_total ?? undefined,
              stripe_customer_id: typeof session.customer === "string" ? session.customer : null,
              stripe_payment_intent_id:
                typeof session.payment_intent === "string" ? session.payment_intent : null,
              current_period_start: periodStart.toISOString(),
              current_period_end: periodEnd.toISOString(),
            })
            .eq("stripe_checkout_session_id", session.id)
            .select("coupon_id")
            .maybeSingle();

          if (updated?.coupon_id) {
            await supabaseAdmin
              .rpc("increment_coupon_redemption", { _coupon_id: updated.coupon_id })
              .then(
                () => {},
                () => {
                  console.warn(
                    "increment_coupon_redemption RPC not available; redemption count not incremented.",
                  );
                },
              );
          }
        }

        switch (event.type) {
          case "checkout.session.completed": {
            const session = event.data.object as Stripe.Checkout.Session;
            if (session.payment_status === "paid") await activateSubscription(session);
            break;
          }
          case "checkout.session.async_payment_succeeded": {
            await activateSubscription(event.data.object as Stripe.Checkout.Session);
            break;
          }
          case "checkout.session.async_payment_failed":
          case "checkout.session.expired": {
            const session = event.data.object as Stripe.Checkout.Session;
            await supabaseAdmin
              .from("subscriptions")
              .update({ status: "canceled" })
              .eq("stripe_checkout_session_id", session.id);
            break;
          }
          default:
            break;
        }

        return new Response(JSON.stringify({ received: true }), {
          headers: { "Content-Type": "application/json" },
        });
      },
    },
  },
});
