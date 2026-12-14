import { Invoice } from "./api/fetchClassInvoices";

export interface CycleExtension {
    cycleNumber: number;
    extendedDays: number;
}

export interface CycleSummary {
    cycleNumber: number;
    label: string;
    shortLabel: string;
    startDateStr: string;
    endDateStr: string;
    formattedRange: string;
    formattedRangeShort: string;
    dueDate?: string;
    isCurrent: boolean;
    extendedDays: number;
    totalStudents: number;
    paidCount: number;
    unpaidCount: number;
    overdueCount: number;
    totalBilled: number;
    totalCollected: number;
    totalOutstanding: number;
    collectionRate: number;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function addDays(date: Date, days: number): Date {
    const result = new Date(date.getTime());
    result.setDate(result.getDate() + days);
    return result;
}

export function addMonths(date: Date, months: number): Date {
    const result = new Date(date.getTime());
    const originalDay = result.getDate();
    result.setMonth(result.getMonth() + months);
    if (result.getDate() < originalDay) {
        result.setDate(0); // clamp to last day of previous month
    }
    return result;
}

export function computeExtendedCycleRange(
    classStartDate: Date,
    cycleNumber: number,
    intervalMonths: number,
    extensions: CycleExtension[] = [],
    classEndDate?: Date | null
) {
    const priorShiftDays = extensions
        .filter((e) => e.cycleNumber < cycleNumber)
        .reduce((sum, e) => sum + (Number(e.extendedDays) || 0), 0);
    const currentExtraDays = extensions
        .filter((e) => e.cycleNumber === cycleNumber)
        .reduce((sum, e) => sum + (Number(e.extendedDays) || 0), 0);

    const cycleStart = addDays(addMonths(classStartDate, (cycleNumber - 1) * intervalMonths), priorShiftDays);
    const nextStart = addDays(addMonths(classStartDate, cycleNumber * intervalMonths), priorShiftDays + currentExtraDays);
    let cycleEnd = addDays(nextStart, -1);

    if (classEndDate && cycleEnd > classEndDate) {
        cycleEnd = classEndDate;
    }

    return {
        cycleStart,
        cycleEnd,
        nextStart,
        priorShiftDays,
        currentExtraDays,
    };
}

/**
 * Finds the cycle containing `leaveDate` and calculates how many days
 * its end date must be extended to grant +1 makeup session on the class's next scheduled day.
 */
export function calculateNextSessionExtension(
    classStartDate: Date,
    leaveDate: Date,
    intervalMonths: number,
    scheduleDays: string[],
    existingExtensions: CycleExtension[] = []
) {
    let targetCycle = 1;
    let targetCycleEnd = addDays(addMonths(classStartDate, intervalMonths), -1);

    for (let c = 1; c <= 240; c++) {
        const { cycleStart, cycleEnd } = computeExtendedCycleRange(
            classStartDate,
            c,
            intervalMonths,
            existingExtensions,
            null
        );
        targetCycle = c;
        targetCycleEnd = cycleEnd;
        if (leaveDate.getTime() <= cycleEnd.getTime() || (c === 1 && leaveDate.getTime() < cycleStart.getTime())) {
            break;
        }
    }

    const normalizedDays = new Set(scheduleDays.map((d) => d.trim().toLowerCase()));
    let extendedDays = 7;
    let newCycleEnd = addDays(targetCycleEnd, 7);

    if (normalizedDays.size > 0) {
        for (let offset = 1; offset <= 14; offset++) {
            const candidate = addDays(targetCycleEnd, offset);
            const dayName = DAY_NAMES[candidate.getDay()].toLowerCase();
            if (normalizedDays.has(dayName)) {
                extendedDays = offset;
                newCycleEnd = candidate;
                break;
            }
        }
    }

    return {
        affectedCycleNumber: targetCycle,
        extendedDays,
        previousCycleEnd: targetCycleEnd,
        newCycleEnd,
    };
}

export function parseDate(dateStr?: string): Date | null {
    if (!dateStr) return null;
    try {
        if (dateStr.includes('/')) {
            const parts = dateStr.split('/');
            if (parts.length === 3) {
                // Check if MM/DD/YYYY
                return new Date(Number(parts[2]), Number(parts[0]) - 1, Number(parts[1]));
            }
        }
        if (dateStr.includes('-')) {
            const parts = dateStr.split('T')[0].split('-');
            if (parts.length === 3) {
                return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
            }
        }
        const d = new Date(dateStr);
        return isNaN(d.getTime()) ? null : d;
    } catch {
        return null;
    }
}

export function formatDateYMD(date: Date): string {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

export function formatDateDisplay(date: Date): string {
    return date.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
}

export function formatDateSlash(date: Date): string {
    const dd = String(date.getDate()).padStart(2, '0');
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const yyyy = date.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
}

/**
 * Computes cycle date range and statistics for a given cycle version.
 */
export function getCycleDetails(
    cycleNumber: number,
    invoices: Invoice[],
    classStartDateStr?: string,
    classEndDateStr?: string,
    tuitionType?: string,
    billingIntervalMonths?: number,
    extensions: CycleExtension[] = []
): CycleSummary {
    const cycleInvoices = invoices.filter(inv => inv.version === cycleNumber);
    const now = new Date();

    const start = parseDate(classStartDateStr) || (cycleInvoices[0]?.created_date ? parseDate(cycleInvoices[0].created_date) : null) || new Date();
    const end = parseDate(classEndDateStr);

    const interval = billingIntervalMonths || (tuitionType === 'Quarter' ? 3 : 1);

    let cycleStart: Date;
    let cycleEnd: Date;
    let extendedDays = 0;

    if (tuitionType === 'Course') {
        cycleStart = start;
        cycleEnd = end || start;
    } else {
        const range = computeExtendedCycleRange(start, cycleNumber, interval, extensions, end);
        cycleStart = range.cycleStart;
        cycleEnd = range.cycleEnd;
        extendedDays = range.currentExtraDays;
    }

    // Due date from invoices (if any exist)
    const dueDate = cycleInvoices[0]?.due_date;

    // Check if current cycle (active today)
    const isCurrent = now >= cycleStart && now <= new Date(cycleEnd.getTime() + 24 * 60 * 60 * 1000 - 1);

    // Calculate billing statistics for this cycle
    let totalBilled = 0;
    let totalCollected = 0;
    let totalOutstanding = 0;
    let paidCount = 0;
    let unpaidCount = 0;
    let overdueCount = 0;

    cycleInvoices.forEach(inv => {
        const amt = Number(inv.amount) || 0;
        totalBilled += amt;
        if (inv.is_paid === 1) {
            totalCollected += amt;
            paidCount++;
        } else {
            totalOutstanding += amt;
            unpaidCount++;
            if (inv.due_date && new Date(inv.due_date) < now) {
                overdueCount++;
            }
        }
    });

    const collectionRate = totalBilled > 0 ? (totalCollected / totalBilled) * 100 : 0;

    return {
        cycleNumber,
        label: `Cycle ${cycleNumber} (Term ${cycleNumber})`,
        shortLabel: `Cycle ${cycleNumber}`,
        startDateStr: formatDateYMD(cycleStart),
        endDateStr: formatDateYMD(cycleEnd),
        formattedRange: `${formatDateDisplay(cycleStart)} – ${formatDateDisplay(cycleEnd)}`,
        formattedRangeShort: `${formatDateSlash(cycleStart)} – ${formatDateSlash(cycleEnd)}`,
        dueDate,
        isCurrent,
        extendedDays,
        totalStudents: cycleInvoices.length,
        paidCount,
        unpaidCount,
        overdueCount,
        totalBilled,
        totalCollected,
        totalOutstanding,
        collectionRate
    };
}

/**
 * Extracts and calculates summaries for all available cycles in the class.
 */
export function getAllClassCycles(
    invoices: Invoice[],
    classStartDateStr?: string,
    classEndDateStr?: string,
    tuitionType?: string,
    billingIntervalMonths?: number,
    extensions: CycleExtension[] = []
): CycleSummary[] {
    const versionsSet = new Set<number>();
    invoices.forEach(inv => {
        if (inv.version) versionsSet.add(inv.version);
    });

    // If invoices exist, sort them ascending
    let versions = Array.from(versionsSet).sort((a, b) => a - b);

    // If no invoices exist yet, at least generate Cycle 1
    if (versions.length === 0) {
        versions = [1];
    }

    return versions.map(v => 
        getCycleDetails(v, invoices, classStartDateStr, classEndDateStr, tuitionType, billingIntervalMonths, extensions)
    );
}

export interface CurrentCycleRange {
    cycleNumber: number;
    startDateDisplay: string;
    endDateDisplay: string;
    extendedDays: number;
}

/**
 * Computes the current active cycle/term date range for a class based on today's date,
 * respecting billing interval and approved cycle extensions.
 */
export function getCurrentClassCycleRange(params: {
    classStartDateStr?: string;
    classEndDateStr?: string | null;
    tuitionType?: string;
    billingIntervalMonths?: number;
    extensions?: CycleExtension[];
}): CurrentCycleRange | null {
    const start = parseDate(params.classStartDateStr);
    if (!start) return null;

    const end = parseDate(params.classEndDateStr || undefined);
    const extensions = params.extensions || [];

    if (params.tuitionType === 'Course' && end) {
        return {
            cycleNumber: 1,
            startDateDisplay: formatDateDisplay(start),
            endDateDisplay: formatDateDisplay(end),
            extendedDays: 0,
        };
    }

    const interval = params.billingIntervalMonths || (params.tuitionType === 'Quarter' ? 3 : 1);
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    let lastValid: CurrentCycleRange | null = null;

    for (let c = 1; c <= 240; c++) {
        const { cycleStart, cycleEnd, currentExtraDays } = computeExtendedCycleRange(
            start,
            c,
            interval,
            extensions,
            end
        );

        if (end && cycleStart.getTime() > end.getTime()) {
            break;
        }

        const candidate: CurrentCycleRange = {
            cycleNumber: c,
            startDateDisplay: formatDateDisplay(cycleStart),
            endDateDisplay: formatDateDisplay(cycleEnd),
            extendedDays: currentExtraDays,
        };
        lastValid = candidate;

        const cycleEndBoundary = new Date(
            cycleEnd.getFullYear(),
            cycleEnd.getMonth(),
            cycleEnd.getDate(),
            23,
            59,
            59,
            999
        );
        if (todayStart.getTime() <= cycleEndBoundary.getTime()) {
            return candidate;
        }
    }

    return lastValid;
}
