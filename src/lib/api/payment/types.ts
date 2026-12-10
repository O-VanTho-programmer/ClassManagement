export interface PublicHubInfo {
    hub_id: number;
    hub_name: string;
    description?: string | null;
    total_students?: number;
    total_classes?: number;
}

export interface PublicStudent {
    student_id: number;
    student_name: string;
    date_of_birth: string | null;
    hub_id: number;
    hub_name: string;
    unpaid_invoices_count: number;
    total_unpaid_amount: string | number;
}

export interface PublicStudentsResponse {
    message: string;
    students: PublicStudent[];
    hub?: PublicHubInfo | null;
}

export interface UnpaidInvoiceItem {
    invoice_id: number;
    class_id: number;
    class_name: string;
    subject: string;
    tuition_type: string;
    teacher_name: string | null;
    version: number;
    amount: string | number;
    due_date: string;
    is_paid: number;
    is_overdue: number;
}

export interface StudentUnpaidClassesResponse {
    message: string;
    student: {
        student_id: number;
        student_name: string;
        date_of_birth: string | null;
        hub_id: number;
        hub_name: string;
    };
    unpaid_invoices: UnpaidInvoiceItem[];
    recent_paid_invoices: any[];
}

export interface CreatePaymentOrderPayload {
    studentId: number;
    invoiceIds: number[];
}

export interface PaymentOrderItem {
    invoice_id: number;
    class_id: number;
    class_name: string;
    subject: string;
    version: number;
    amount: number | string;
}

export interface PaymentOrder {
    order_id: number;
    order_code: string;
    total_amount: number;
    student_id: number;
    student_name: string;
    hub_id: number;
    hub_name?: string;
    status: 'Pending' | 'Completed' | 'Failed';
    items: PaymentOrderItem[];
    bank_details: {
        bank_id: string;
        account_no: string;
        account_name: string;
        transfer_memo: string;
        amount: number;
    };
    viet_qr_url: string;
    transaction?: {
        transaction_id: number;
        idempotency_key: string;
        bank_transaction_ref: string;
        payment_method: string;
        paid_at: string;
    } | null;
}

export interface CreatePaymentOrderResponse {
    message: string;
    order: PaymentOrder;
}

export interface PaymentOrderStatusResponse {
    message: string;
    order: PaymentOrder;
}
