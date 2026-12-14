'use client';

import { useEffect, useState } from "react";
import SideNavigation from "../SideNavigation/SideNavigation"
import { MenuIcon, BellElectricIcon, CalendarClock, CalendarDays, GraduationCapIcon, BookPlusIcon, HatGlasses, BookCopy, LucideUsers, BookMarkedIcon, Bell, CreditCard, QrCode, Banknote, FileText, Bot } from "lucide-react";
import HeaderDashboard from "../HeaderDashboard/HeaderDashboard";
import TeacherAgentWidget from "../TeacherAgentWidget/TeacherAgentWidget";
import { usePathname } from "next/navigation";

export default function LayoutDashboardHub({ children }: { children: React.ReactNode }) {

    const navigationSections = [
        {
            title: 'Class Management',
            items: [
                { name: 'Classes', icon: GraduationCapIcon, href: '/classes' },
                { name: 'Attendance', icon: CalendarDays, href: '/attendance' },
                { name: 'Grade Books', icon: BookMarkedIcon, href: '/grade_book' },
            ]
        },
        {
            title: 'Homework',
            items: [
                { name: 'Homework List', icon: BookPlusIcon, href: '/homework_list' }
            ]
        },
        {
            title: 'Schedule',
            items: [
                { name: 'Class Schedule', icon: CalendarClock, href: '/class_schedule' },
                { name: 'Class Period', icon: BellElectricIcon, href: '/time_table' },
            ]
        },
        {
            title: 'Tuition & Billing',
            items: [
                { name: 'Tuition Overview', icon: CreditCard, href: '/tuition' },
                { name: 'Cashier Counter', icon: Banknote, href: '/cashier' },
                { name: 'Public Tuition Gate', icon: QrCode, href: '/public/tuition', isPublic: true, targetBlank: true },
            ]
        },
        {
            title: 'Notifications',
            items: [
                { name: 'Notifications', icon: Bell, href: '/notifications' },
            ]
        },
        {
            title: 'AI Assistant',
            items: [
                { name: 'AI Agent', icon: Bot, href: '/ai_agent' },
            ]
        },
        {
            title: 'Management',
            items: [
                { name: 'Teacher', icon: HatGlasses, href: '/teacher' },
                { name: 'Classes', icon: BookCopy, href: '/class_management' },
                { name: 'Students', icon: LucideUsers, href: '/students_management' },
                { name: 'Request Form', icon: FileText, href: '/request_form' },
            ]
        },
    ];

    const [isNavOpen, setIsNavOpen] = useState(false);
    const [isNavShrunk, setIsNavShrunk] = useState(false);
    const pathname = usePathname();
    const [currentPage, setCurrentPage] = useState('');

    useEffect(() => {
        setCurrentPage(pathname);
    }, [pathname]);

    const toggleNav = () => {
        setIsNavOpen(!isNavOpen);
    };

    const toggleShrink = () => {
        setIsNavShrunk(!isNavShrunk);
    };

    return (
        <div className="min-h-screen bg-gray-100 font-sans text-gray-900">
            <div className="flex h-screen">
                {/* Mobile menu button */}
                <div className="fixed top-4 left-4 z-50 md:hidden">
                    <button onClick={toggleNav} className="cursor-pointer p-2 rounded-full bg-slate-800 text-white shadow-lg focus:outline-none focus:ring-2 focus:ring-slate-400">
                        <MenuIcon className="h-6 w-6" />
                    </button>
                </div>

                <SideNavigation
                    isOpen={isNavOpen}
                    toggleNav={toggleNav}
                    activePage={currentPage}
                    isShrunk={isNavShrunk}
                    navigationSections={navigationSections}
                    toggleShrink={toggleShrink} />
                <main className={`flex-1 overflow-y-auto overflow-x-hidden transition-all duration-300 md:pt-0 bg-gray-50 relative`}>
                    <HeaderDashboard />
                    <div className="container py-6">
                        {children}
                    </div>
                    <TeacherAgentWidget />
                </main>
            </div>
        </div>
    );
}