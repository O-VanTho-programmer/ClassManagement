import { redirect } from 'next/navigation';

export default async function HubPublicTuitionRedirect({
    params,
}: {
    params: Promise<{ hub_id: string }>;
}) {
    const { hub_id } = await params;
    redirect(`/public/tuition/${hub_id}`);
}
