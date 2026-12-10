import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { 
    fetchPublicStudents, 
    fetchPublicHubs,
    fetchStudentUnpaidClasses, 
    createPaymentOrder, 
    fetchOrderStatus, 
    simulateBankingWebhook 
} from "@/lib/api/payment/paymentApi";
import { CreatePaymentOrderPayload } from "@/lib/api/payment/types";

/**
 * Hook to query public students list with search and hub filter
 */
export function useGetPublicStudents(query: string = "", hubId?: string | number) {
    return useQuery({
        queryKey: ['public_payment_students', query, hubId?.toString() || 'all'],
        queryFn: () => fetchPublicStudents(query, hubId),
        staleTime: 1000 * 60, // 1 minute
    });
}

/**
 * Hook to query active hubs for public tuition hub selection
 */
export function useGetPublicHubs() {
    return useQuery({
        queryKey: ['public_payment_hubs'],
        queryFn: () => fetchPublicHubs(),
        staleTime: 1000 * 60 * 5, // 5 minutes
    });
}

/**
 * Hook to query unpaid classes for a student
 */
export function useGetStudentUnpaidClasses(studentId: number | null) {
    return useQuery({
        queryKey: ['public_student_unpaid_classes', studentId],
        queryFn: () => fetchStudentUnpaidClasses(studentId!),
        enabled: !!studentId,
        staleTime: 1000 * 30,
    });
}

/**
 * Mutation hook to create a multi-class payment order
 */
export function useCreatePaymentOrder() {
    return useMutation({
        mutationFn: (payload: CreatePaymentOrderPayload) => createPaymentOrder(payload),
    });
}

/**
 * Polling hook to listen for order status updates
 */
export function useGetPaymentOrderStatus(orderCode: string | null, isWaiting: boolean) {
    return useQuery({
        queryKey: ['public_payment_order_status', orderCode],
        queryFn: () => fetchOrderStatus(orderCode!),
        enabled: !!orderCode && isWaiting,
        refetchInterval: isWaiting ? 3000 : false, // Poll every 3 seconds while waiting for bank transfer
    });
}

/**
 * Mutation hook to simulate banking webhook for instant testing
 */
export function useSimulateBankingWebhook() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (orderCode: string) => simulateBankingWebhook(orderCode),
        onSuccess: (_data, orderCode) => {
            queryClient.invalidateQueries({ queryKey: ['public_payment_order_status', orderCode] });
        }
    });
}
