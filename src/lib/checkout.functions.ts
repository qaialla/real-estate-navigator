// Cria uma Stripe Checkout Session para um plano (anual, pago à vista — cartão ou Pix).
// Equivalente ao create-checkout-session; roda como server function do TanStack Start.
// Secrets necessários: STRIPE_SECRET_KEY (Project Settings > Secrets).
import { createServerFn } from "@tanstack/react-start";

export type CreateCheckoutInput = {
  orgId: string;
  planCode: string;
  couponCode?: string;
  origin?: string;
};

export const createCheckoutSession = createServerFn({ method: "POST" })
  .inputValidator((input: CreateCheckoutInput) => {
    if (!input?.orgId || !input?.planCode) {
      throw new Error("orgId e planCode são obrigatórios");
    }
    return input;
  })
  .handler(async ({ data }) => {
    const { orgId, planCode, couponCode, origin } = data;

    const Stripe = (await import("stripe")).default;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: plan, error: planError } = await supabaseAdmin
      .from("plans")
      .select("*")
      .eq("code", planCode)
      .eq("is_active", true)
      .maybeSingle();
    if (planError || !plan) throw new Error("Plano não encontrado");

    let amountCents = plan.annual_price_cents as number;
    let couponId: string | null = null;

    if (couponCode) {
      const { data: coupon } = await supabaseAdmin
        .from("coupons")
        .select("*")
        .eq("code", couponCode.toUpperCase())
        .eq("is_active", true)
        .maybeSingle();

      const valid =
        coupon &&
        (!coupon.valid_until || new Date(coupon.valid_until) > new Date()) &&
        (!coupon.max_redemptions || coupon.redeemed_count < coupon.max_redemptions);

      if (valid && coupon) {
        couponId = coupon.id;
        if (coupon.discount_type === "percent") {
          amountCents = Math.round(amountCents * (1 - Number(coupon.discount_value) / 100));
        } else {
          amountCents = Math.max(0, amountCents - Math.round(Number(coupon.discount_value)));
        }
      }
    }

    const stripe = new Stripe(process.env["STRIPE_SECRET_KEY"]!, {
      apiVersion: "2025-08-27.basil" as never,
    });
    const appOrigin = origin || "http://localhost:8080";

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card", "pix"] as never,
      line_items: [
        {
          price_data: {
            currency: "brl",
            product_data: { name: `QP Imob — ${plan.name} (assinatura anual)` },
            unit_amount: amountCents,
          },
          quantity: 1,
        },
      ],
      success_url: `${appOrigin}/checkout/sucesso`,
      cancel_url: `${appOrigin}/precos`,
      metadata: { org_id: orgId, plan_id: plan.id, plan_code: plan.code, coupon_id: couponId ?? "" },
    });

    await supabaseAdmin.from("subscriptions").insert({
      org_id: orgId,
      plan_id: plan.id,
      coupon_id: couponId,
      status: "pending",
      stripe_checkout_session_id: session.id,
      amount_paid_cents: amountCents,
    });

    return { url: session.url };
  });
