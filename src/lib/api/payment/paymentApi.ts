import api from "@/lib/axios";
import {
    PublicStudent,
    PublicHubInfo,
    PublicStudentsResponse,
    StudentUnpaidClassesResponse,
    CreatePaymentOrderPayload,
    CreatePaymentOrderResponse,
    PaymentOrderStatusResponse
} from "./types";

/**
 * Fetch students for public payment portal search & selection
 */
export async function fetchPublicStudents(query: string = "", hubId?: string | number): Promise<PublicStudentsResponse> {
    const res = await api.get<PublicStudentsResponse>('/public/payment/students', {
        params: { query, hubId }
    });
    return res.data;
}

/**
 * Fetch active hubs list for public tuition hub selection
 */
export async function fetchPublicHubs(): Promise<PublicHubInfo[]> {
    const res = await api.get<{ message: string; hubs: PublicHubInfo[] }>('/public/payment/hubs');
    return res.data.hubs || [];
}

/**
 * Fetch unpaid invoices and classes for a selected student
 */
export async function fetchStudentUnpaidClasses(studentId: number | string): Promise<StudentUnpaidClassesResponse> {
    const res = await api.get<StudentUnpaidClassesResponse>('/public/payment/student-classes', {
        params: { studentId }
    });
    return res.data;
}

/**
 * Create a combined payment order for selected class invoices
 */
export async function createPaymentOrder(payload: CreatePaymentOrderPayload): Promise<CreatePaymentOrderResponse> {
    const res = await api.post<CreatePaymentOrderResponse>('/public/payment/create-order', payload);
    return res.data;
}

/**
 * Fetch order status and transaction receipt details
 */
export async function fetchOrderStatus(orderCode: string): Promise<PaymentOrderStatusResponse> {
    const res = await api.get<PaymentOrderStatusResponse>(`/public/payment/order-status/${orderCode}`);
    return res.data;
}

/**
 * Trigger simulated banking webhook for QA testing
 */
export async function simulateBankingWebhook(orderCode: string): Promise<any> {
    const res = await api.post('/public/payment/simulate-webhook', { order_code: orderCode });
    return res.data;
}
