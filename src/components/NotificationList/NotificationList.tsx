import { useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import NotificationItem from "../NotificationItem/NotificationItem";
import { BellOff, ListChecks } from "lucide-react";
import Button from "../Button/Button";
import { NotificationItemProps } from "@/types/Notification";

interface NotificationListProps {
    title: string,
    notificationsData?: NotificationItemProps[]
    isOpen: boolean,
    onClose: () => void
}

const NotificationList = ({ title = "Notification", notificationsData, isOpen, onClose }: NotificationListProps) => {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (ref && !ref.current?.contains(event.target as Node)) {
                onClose();
            }
        }

        if (isOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        }
    }, [isOpen, onClose])

    if (!isOpen) {
        return null;
    }

    const { hub_id } = useParams<{ hub_id: string }>();
    const router = useRouter();

    const handleViewAll = () => {
        onClose();
        if (hub_id) {
            router.push(`/dashboard/hub/${hub_id}/notifications`);
        }
    };

    return (
        <div ref={ref} className="absolute min-w-3xs md:min-w-sm rounded-lg shadow-lg overflow-hidden bg-white right-0 z-50 border border-slate-200">
            <div className="flex justify-between items-center p-4 border-b border-gray-200">
                <h3 className="font-bold text-gray-800">{title}</h3>
                <button onClick={handleViewAll} className="cursor-pointer text-blue-500 hover:text-blue-700 text-sm">
                    View Center
                </button>
            </div>

            {notificationsData && notificationsData.length > 0 ? (
                <div className="overflow-y-auto max-h-[400px]">
                    {notificationsData.map((notification, index) => (
                        <NotificationItem
                            key={index}
                            type={notification.type}
                            badgeText={notification.badgeText}
                            badgeColor={notification.badgeColor}
                            title={notification.title}
                            description={notification.description}
                            timestamp={notification.timestamp}
                        />
                    ))}
                </div>
            ) : (
                <div className="flex flex-col items-center justify-between text-gray-500 py-6">
                    <BellOff size={22} className="text-gray-400 mb-1" />
                    <p className="text-sm font-medium">No new notifications</p>
                </div>
            )}

            <div className="p-3 border-t border-gray-200 text-center">
                <Button onClick={handleViewAll} color="blue" icon={ListChecks} title="View All Notifications"/>
            </div>
        </div>
    );
};

export default NotificationList;