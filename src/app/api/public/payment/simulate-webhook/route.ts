import pool from "@/lib/db";
import { signWebhookPayload } from "@/lib/webhookSecurity";
import { generateId } from "@/utils/generateId";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
    try {
        const body = await req.json();
        const { order_code } = body;

        if (!order_code) {
            return NextResponse.json({ message: "Bad Request: order_code is required" }, { status: 400 });
        }

        // 1. Fetch order details to know the exact amount
        const [orderRows]: any[] = await pool.query(
            "SELECT PaymentOrderId, TotalAmount, Status FROM payment_order WHERE OrderCode = ?",
            [order_code]
        );

        if (orderRows.length === 0) {
            return NextResponse.json({ message: "Order not found" }, { status: 404 });
        }

        const order = orderRows[0];
        if (order.Status === "Completed") {
            return NextResponse.json({ message: "Order is already completed", status: "already_completed" }, { status: 200 });
        }

        // 2. Generate a synthetic banking transaction payload
        const syntheticTxRef = `FT${Date.now()}${generateId(4).toUpperCase()}`;
        const syntheticIdempotencyKey = `SIM_WEBHOOK_${syntheticTxRef}`;

        const simulatedPayload = {
            idempotency_key: syntheticIdempotencyKey,
            amount: Number(order.TotalAmount),
            description: `Transfer for tuition order ${order_code}`,
            bank_transaction_ref: syntheticTxRef,
            account_no: "0948888999",
            bank: "MBBank"
        };

        // 3. Post to the webhook handler endpoint with HMAC signature
        const host = req.headers.get("host") || "localhost:3000";
        const protocol = host.startsWith("localhost") ? "http" : "https";
        const webhookUrl = `${protocol}://${host}/api/webhooks/banking`;

        const rawPayload = JSON.stringify(simulatedPayload);
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (process.env.WEBHOOK_SECRET) {
            const { signature, timestamp } = signWebhookPayload(rawPayload, process.env.WEBHOOK_SECRET);
            headers["x-webhook-signature"] = signature;
            headers["x-webhook-timestamp"] = timestamp;
        }

        const webhookResponse = await fetch(webhookUrl, {
            method: "POST",
            headers,
            body: rawPayload
        });

        const webhookResult = await webhookResponse.json();

        return NextResponse.json({
            message: "Simulation triggered successfully",
            simulated_payload: simulatedPayload,
            webhook_result: webhookResult
        }, { status: webhookResponse.status });

    } catch (error) {
        console.error("Error simulating banking webhook:", error);
        return NextResponse.json({ message: "Server error simulating webhook" }, { status: 500 });
    }
}
