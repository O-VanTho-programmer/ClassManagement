import { useState } from "react";
import SquareButton from "../SquareButton/SquareButton";
import NotificationList from "../NotificationList/NotificationList";
import { Bell } from "lucide-react";
import { useGetNotifications } from "@/hooks/useGetNotifications";
import { useParams } from "next/navigation";

export default function UserNotification() {
    const [dropMenu, setDropMenu] = useState(false);

    const { hub_id } = useParams<{ hub_id: string }>();
    const { data: notificationRaw } = useGetNotifications(hub_id);

    const unreadCount = notificationRaw?.filter(n => !n.read && !n.deleted).length || 0;

    const notificationsData = notificationRaw?.map((data) => {
        let badgeColor = 'bg-gray-100 text-gray-800';
        if (data.category === 'tuition') {
            badgeColor = 'bg-emerald-50 text-emerald-700 border border-emerald-200';
        } else if (data.category === 'homework') {
            badgeColor = 'bg-blue-50 text-blue-700 border border-blue-200';
        } else if (data.category === 'class') {
            badgeColor = 'bg-green-50 text-green-700 border border-green-200';
        } else if (data.category === 'system') {
            badgeColor = 'bg-purple-50 text-purple-700 border border-purple-200';
        }

        return {
            type: 'inform' as const,
            badgeText: data.category.toUpperCase(),
            badgeColor,
            title: data.subject,
            description: data.snippet,
            timestamp: new Date(data.date).toLocaleString('en-US', {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            })
        };
    }) || [];

    return (
        <div className="relative">
            <SquareButton onClick={() => setDropMenu(prev => !prev)} color="gray" icon={Bell} />
            {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-red-500 text-[10px] font-extrabold text-white shadow-sm pointer-events-none ring-2 ring-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                </span>
            )}
            <NotificationList isOpen={dropMenu} onClose={() => setDropMenu(false)} title="Notifications" notificationsData={notificationsData} />
        </div>
    )
}