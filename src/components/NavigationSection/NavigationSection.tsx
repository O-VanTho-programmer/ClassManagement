import { LucideIcon, ExternalLink } from "lucide-react";
import Link from "next/link";

type NavigationSectionProps = {
    title: string;
    items: { 
        name: string; 
        icon: LucideIcon; 
        href: string;
        isPublic?: boolean;
        targetBlank?: boolean;
    }[];
    hubId: string;
    activePage: string;
    isShrunk: boolean;
}

export default function NavigationSection({ title, items, hubId, activePage, isShrunk }: NavigationSectionProps) {

    return (
        <div className={`${!isShrunk ? 'mb-6' : ''} transition duration-500`}>
            {!isShrunk && (
                <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-2 transition duration-500">
                    {title}
                </h2>
            )}
            <ul>
                {items.map((item) => {
                    const targetUrl = item.isPublic 
                        ? `/public/tuition/${hubId}` 
                        : `/dashboard/hub/${hubId}${item.href}`;
                    const isActive = !item.isPublic && activePage.includes(item.href);

                    return (
                        <li key={item.name} className="mb-2 transition duration-500" title={isShrunk ? item.name : undefined}>
                            <Link
                                href={targetUrl}
                                target={item.targetBlank ? "_blank" : undefined}
                                rel={item.targetBlank ? "noopener noreferrer" : undefined}
                                className={`flex items-center w-full px-4 py-3 rounded-lg transition-colors duration-500 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-opacity-50 ${isActive ? 'bg-slate-700 text-blue-400' : 'text-slate-200 hover:bg-slate-700 hover:text-white'}`}
                            >   
                                <div className="flex items-center w-full max-h-6 transition duration-500">
                                    <item.icon className={`h-5 w-5 ${isShrunk ? 'mx-auto' : 'mr-3'}`} />
                                    <span className={`text-base font-semibold transition-opacity duration-500 ${isShrunk ? 'opacity-0 w-0 overflow-hidden' : 'opacity-100 w-auto'}`}>{item.name}</span>
                                    {item.isPublic && !isShrunk && (
                                        <ExternalLink className="h-3.5 w-3.5 ml-auto opacity-60 text-slate-400" />
                                    )}
                                </div>
                            </Link>
                        </li>   
                    );
                })}
            </ul>
        </div>
    );

}