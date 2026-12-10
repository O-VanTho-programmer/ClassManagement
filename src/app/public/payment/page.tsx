'use client';

import { useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function PaymentRedirectContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const hubId = searchParams.get('hubId') || searchParams.get('hub_id');

    useEffect(() => {
        if (hubId) {
            router.replace(`/public/tuition/${hubId}`);
        } else {
            router.replace('/public/tuition');
        }
    }, [router, hubId]);

    return null;
}

export default function PaymentRedirect() {
    return (
        <Suspense fallback={null}>
            <PaymentRedirectContent />
        </Suspense>
    );
}
