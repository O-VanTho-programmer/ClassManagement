'use client';

import React, { useState } from 'react';
import { useParams } from 'next/navigation';
import TuitionHeader, { PaymentStep } from '../components/TuitionHeader';
import StudentSelectionStep from '../components/StudentSelectionStep';
import ClassSelectionStep from '../components/ClassSelectionStep';
import VietQrCheckoutStep from '../components/VietQrCheckoutStep';
import DigitalReceiptStep from '../components/DigitalReceiptStep';
import { PublicStudent, PaymentOrder } from '@/lib/api/payment/types';

export default function HubTuitionPaymentGate() {
    const params = useParams();
    const hubId = params?.hub_id as string;

    const [step, setStep] = useState<PaymentStep>('select_student');
    const [selectedStudent, setSelectedStudent] = useState<PublicStudent | null>(null);
    const [order, setOrder] = useState<PaymentOrder | null>(null);
    const [hubName, setHubName] = useState<string>('');

    const handleSelectStudent = (student: PublicStudent) => {
        setSelectedStudent(student);
        if (student.hub_name && !hubName) {
            setHubName(student.hub_name);
        }
        setStep('select_classes');
    };

    const handleOrderCreated = (createdOrder: PaymentOrder) => {
        setOrder(createdOrder);
        setStep('scan_vietqr');
    };

    const handlePaymentCompleted = (completedOrder: PaymentOrder) => {
        setOrder(completedOrder);
        setStep('digital_receipt');
    };

    const handleReset = () => {
        setStep('select_student');
        setSelectedStudent(null);
        setOrder(null);
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/40 to-indigo-50/30 text-slate-900 flex flex-col justify-between selection:bg-blue-500 selection:text-white">
            <TuitionHeader currentStep={step} hubName={hubName} />

            <main className="max-w-5xl mx-auto w-full p-4 sm:p-6 md:p-8 flex-1 flex flex-col justify-center">
                {step === 'select_student' && (
                    <StudentSelectionStep
                        hubId={hubId}
                        onSelectStudent={handleSelectStudent}
                        onHubLoaded={setHubName}
                    />
                )}

                {step === 'select_classes' && selectedStudent && (
                    <ClassSelectionStep
                        student={selectedStudent}
                        onBack={() => setStep('select_student')}
                        onOrderCreated={handleOrderCreated}
                    />
                )}

                {step === 'scan_vietqr' && order && (
                    <VietQrCheckoutStep
                        order={order}
                        onBack={() => setStep('select_classes')}
                        onPaymentCompleted={handlePaymentCompleted}
                    />
                )}

                {step === 'digital_receipt' && order && (
                    <DigitalReceiptStep
                        order={order}
                        onRestart={handleReset}
                    />
                )}
            </main>

            <footer className="border-t border-slate-200/80 bg-white/60 backdrop-blur-sm p-6 text-center text-xs text-slate-500">
            </footer>
        </div>
    );
}
