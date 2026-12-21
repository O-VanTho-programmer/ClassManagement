'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import {
    Bot,
    X,
    Send,
    Sparkles,
    Settings,
    Plus,
    Calendar,
    Bell,
    BookOpen,
    CheckCircle2,
    Loader2,
    History,
    Trash2,
    CalendarOff,
    Sun,
    Paperclip,
    FileText,
    Wand2
} from 'lucide-react';
import api from '@/lib/axios';
import { useUser } from '@/context/UserContext';
import { useAlert } from '@/components/AlertProvider/AlertContext';
import { MarkdownMessage } from './MarkdownMessage';

const TOOL_DISPLAY_LABELS: Record<string, string> = {
    getMyClassesAndSchedule: 'Checked classes & schedule',
    getMyHomeworkAndSubmissions: 'Checked homework & submissions',
    listHubHomeworkLibrary: 'Searched Homework Library',
    getMyNotifications: 'Checked notifications',
    getAttendanceAndGrades: 'Checked attendance & grades',
    triggerHomeworkAutoGrading: 'Ran AI auto-grading',
    draftLeaveRequest: 'Drafted leave request',
    generateHomeworkAnswerKey: 'Generated AI answer key',
    draftCreateHomework: 'Drafted new homework',
    draftAssignHomework: 'Drafted homework assignment',
    sendClassGroupReminder: 'Sent Telegram group reminder',
};

interface BriefingData {
    shouldShow: boolean;
    date: string;
    dayOfWeek: string;
    agentName: string;
    todayClasses: Array<{
        classId: number;
        className: string;
        subject: string;
        startTime: string;
        endTime: string;
        isOnLeaveToday?: boolean;
        isMakeup?: boolean;
    }>;
    unreadNotifications: {
        count: number;
        items: Array<{ id: number; title: string; snippet: string; deepLink?: string | null }>;
    };
    ungradedHomeworks: Array<{
        classHomeworkId: number;
        classId: number;
        className: string;
        title: string;
        ungradedCount: number;
    }>;
}

interface ConversationSummary {
    conversationId: number;
    title: string;
    updatedDate: string;
}

export default function TeacherAgentWidget() {
    const params = useParams();
    const router = useRouter();
    const user = useUser();
    const { showAlert } = useAlert();
    const hubId = params?.hub_id as string | undefined;

    const [isOpen, setIsOpen] = useState(false);
    const [input, setInput] = useState('');
    const [agentName, setAgentName] = useState('ClassHub Copilot');
    const [isEnabled, setIsEnabled] = useState(true);
    const [briefing, setBriefing] = useState<BriefingData | null>(null);
    const [showBriefingBanner, setShowBriefingBanner] = useState(false);

    const [conversations, setConversations] = useState<ConversationSummary[]>([]);
    const [activeConvId, setActiveConvId] = useState<number | null>(null);
    const [showHistoryDropdown, setShowHistoryDropdown] = useState(false);

    // Track leave & homework drafts already confirmed by teacher in this session
    const [confirmedDrafts, setConfirmedDrafts] = useState<Record<string, boolean>>({});
    const [submittingDraftId, setSubmittingDraftId] = useState<string | null>(null);
    const [draftDueDates, setDraftDueDates] = useState<Record<string, string>>({});
    const [draftAnswerKeys, setDraftAnswerKeys] = useState<Record<string, string>>({});
    const [generatingKeyForCallId, setGeneratingKeyForCallId] = useState<string | null>(null);

    // Track uploaded file attachment for homework creation
    const [attachedFile, setAttachedFile] = useState<{
        fileName: string;
        purpose: 'assignment' | 'answer_key';
        extractedHtml: string;
        previewText: string;
    } | null>(null);
    const [uploadingFile, setUploadingFile] = useState(false);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const activeConvIdRef = useRef<number | null>(null);
    activeConvIdRef.current = activeConvId;
    const messagesEndRef = useRef<HTMLDivElement | null>(null);

    const transport = useMemo(() => {
        if (!hubId) return undefined;
        return new DefaultChatTransport({
            api: `/api/hub/${hubId}/agent/chat`,
            body: () => ({
                conversationId: activeConvIdRef.current,
            }),
            fetch: async (url, init) => {
                const res = await fetch(url, init);
                const convHeader = res.headers.get('x-conversation-id');
                if (convHeader && Number(convHeader) !== activeConvIdRef.current) {
                    setActiveConvId(Number(convHeader));
                }
                return res;
            },
        });
    }, [hubId]);

    const { messages, setMessages, sendMessage, status, error } = useChat({
        transport,
    });

    const isStreaming = status === 'streaming' || status === 'submitted';

    const loadAgentInit = useCallback(async () => {
        if (!hubId) return;
        try {
            const [cfgRes, convRes, briefRes] = await Promise.all([
                api.get(`/hub/${hubId}/agent/config`),
                api.get(`/hub/${hubId}/agent/conversations`),
                api.get(`/hub/${hubId}/agent/briefing`),
            ]);

            if (cfgRes.data?.config) {
                setAgentName(cfgRes.data.config.agentName || 'ClassHub Copilot');
                setIsEnabled(Boolean(cfgRes.data.config.isEnabled));
            }
            if (Array.isArray(convRes.data?.conversations)) {
                setConversations(convRes.data.conversations);
            }
            if (briefRes.data?.shouldShow) {
                setBriefing(briefRes.data);
                setShowBriefingBanner(true);
            }
        } catch (err) {
            console.error('Failed to initialize Teacher Agent Widget:', err);
        }
    }, [hubId]);

    useEffect(() => {
        loadAgentInit();
    }, [loadAgentInit]);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, isOpen]);

    if (!hubId) return null;

    const refreshConversations = async () => {
        try {
            const res = await api.get(`/hub/${hubId}/agent/conversations`);
            setConversations(res.data?.conversations || []);
        } catch {}
    };

    const handleNewChat = () => {
        setActiveConvId(null);
        setMessages([]);
        setShowHistoryDropdown(false);
    };

    const handleSelectConversation = async (convId: number) => {
        try {
            const res = await api.get(`/hub/${hubId}/agent/conversations/${convId}`);
            setActiveConvId(convId);
            setMessages(res.data?.messages || []);
            setShowHistoryDropdown(false);
        } catch (err) {
            showAlert('Failed to load conversation history.', 'error');
        }
    };

    const handleDeleteConversation = async (convId: number, e: React.MouseEvent) => {
        e.stopPropagation();
        try {
            await api.delete(`/hub/${hubId}/agent/conversations/${convId}`);
            if (activeConvId === convId) {
                handleNewChat();
            }
            await refreshConversations();
        } catch {}
    };

    const handleForceBriefing = async () => {
        try {
            const res = await api.get(`/hub/${hubId}/agent/briefing?force=true`);
            if (res.data?.shouldShow) {
                setBriefing(res.data);
                setShowBriefingBanner(true);
            }
        } catch {
            showAlert("Failed to load today's briefing.", 'error');
        }
    };

    const handleConfirmLeaveDraft = async (toolCallId: string, draft: any) => {
        setSubmittingDraftId(toolCallId);
        try {
            await api.post(`/hub/${hubId}/leave-requests`, {
                classId: draft.classId,
                leaveDate: draft.leaveDate,
                dayOfWeek: draft.dayOfWeek,
                startTime: draft.startTime,
                endTime: draft.endTime,
                reason: draft.reason,
                compensationType: draft.compensationType,
                proposedMakeupDate: draft.proposedMakeupDate || null,
                proposedMakeupStartTime: draft.proposedMakeupStartTime || null,
                proposedMakeupEndTime: draft.proposedMakeupEndTime || null,
            });
            setConfirmedDrafts((prev) => ({ ...prev, [toolCallId]: true }));
            showAlert('Leave request submitted to Hub Owner!', 'success');
        } catch (err: any) {
            showAlert(err?.response?.data?.message || 'Failed to submit leave request.', 'error');
        } finally {
            setSubmittingDraftId(null);
        }
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !hubId) return;
        e.target.value = '';
        setUploadingFile(true);
        try {
            const formData = new FormData();
            formData.append('file', file);
            const isAnswerFile = /answer|key|solution/i.test(file.name);
            formData.append('purpose', isAnswerFile ? 'answer_key' : 'assignment');
            const res = await api.post(`/hub/${hubId}/agent/parse_file`, formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });
            setAttachedFile({
                fileName: res.data.fileName,
                purpose: res.data.purpose === 'answer_key' ? 'answer_key' : 'assignment',
                extractedHtml: res.data.extractedHtml,
                previewText: res.data.previewText || '',
            });
            showAlert(`Attached "${res.data.fileName}" (${res.data.purpose === 'answer_key' ? 'Answer Key' : 'Assignment'}).`, 'success');
        } catch (err: any) {
            showAlert(err?.response?.data?.message || 'Failed to parse uploaded file.', 'error');
        } finally {
            setUploadingFile(false);
        }
    };

    const handleGenerateKeyForDraft = async (callId: string, contentHtml: string) => {
        setGeneratingKeyForCallId(callId);
        try {
            const res = await api.post('/ai/generate-answer-key-from-content', {
                content: contentHtml,
                hubId,
            });
            if (res.data?.answerKey) {
                setDraftAnswerKeys((prev) => ({ ...prev, [callId]: res.data.answerKey }));
                showAlert('AI generated draft answer key!', 'success');
            }
        } catch (err: any) {
            showAlert(err?.response?.data?.message || 'Failed to generate AI answer key.', 'error');
        } finally {
            setGeneratingKeyForCallId(null);
        }
    };

    const handleConfirmCreateHomework = async (callId: string, draft: any) => {
        if (!user?.userId) {
            showAlert('Unable to identify current user. Please refresh and try again.', 'error');
            return;
        }
        setSubmittingDraftId(callId);
        try {
            const finalAnswerKey = draftAnswerKeys[callId] ?? draft.answerKeyHtml ?? '';
            const createRes = await api.post('/new_homework', {
                hub_id: Number(hubId),
                title: draft.title,
                content: draft.contentHtml,
                answer_key: finalAnswerKey,
                created_by_user_id: Number(user.userId),
            });
            const createdHomeworkId = Number(createRes.data?.homeworkId);

            if (draft.targetClass?.classId && createdHomeworkId) {
                const chosenDueDate = draftDueDates[callId] || draft.dueDate;
                await api.post('/assign_homework', {
                    homework_id: createdHomeworkId,
                    class_id: Number(draft.targetClass.classId),
                    assigned_date: draft.assignedDate,
                    due_date: chosenDueDate,
                });
                showAlert(
                    `Created "${draft.title}" and assigned to ${draft.targetClass.name}!`,
                    'success'
                );
            } else {
                showAlert(`Created "${draft.title}" in Homework Library!`, 'success');
            }
            setConfirmedDrafts((prev) => ({ ...prev, [callId]: true }));
        } catch (err: any) {
            showAlert(
                err?.response?.data?.message || 'Failed to create or assign homework.',
                'error'
            );
        } finally {
            setSubmittingDraftId(null);
        }
    };

    const handleConfirmAssignHomework = async (callId: string, draft: any) => {
        setSubmittingDraftId(callId);
        try {
            const chosenDueDate = draftDueDates[callId] || draft.dueDate;
            await api.post('/assign_homework', {
                homework_id: Number(draft.homeworkId),
                class_id: Number(draft.classId),
                assigned_date: draft.assignedDate,
                due_date: chosenDueDate,
            });
            setConfirmedDrafts((prev) => ({ ...prev, [callId]: true }));
            showAlert(`Assigned "${draft.homeworkTitle}" to ${draft.className}!`, 'success');
        } catch (err: any) {
            showAlert(err?.response?.data?.message || 'Failed to assign homework.', 'error');
        } finally {
            setSubmittingDraftId(null);
        }
    };

    const handleSend = async (textOverride?: string) => {
        const rawText = (textOverride ?? input).trim();
        if ((!rawText && !attachedFile) || isStreaming) return;
        if (!textOverride) setInput('');

        let finalMessage = rawText || `Here is the uploaded file: ${attachedFile?.fileName}`;
        if (attachedFile) {
            const tag =
                attachedFile.purpose === 'answer_key'
                    ? 'Attached Answer Key File'
                    : 'Attached Assignment File';
            finalMessage += `\n\n[${tag}: ${attachedFile.fileName}]\n${attachedFile.extractedHtml}`;
            setAttachedFile(null);
        }

        await sendMessage({ text: finalMessage });
        setTimeout(refreshConversations, 800);
    };

    const quickPrompts = [
        'Create & assign new homework',
        'Which classes am I teaching today?',
        'Are there any ungraded homework submissions?',
        'Summarize my unread notifications',
    ];

    return (
        <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
            {/* Daily Briefing Card (1x/day on Hub enter or on-demand) */}
            {showBriefingBanner && briefing && !isOpen && (
                <div className="w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-indigo-200 overflow-hidden animate-in fade-in slide-in-from-bottom-3 duration-200">
                    <div className="bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-3 text-white flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Sun className="w-4 h-4 text-amber-300" />
                            <span className="text-xs font-bold tracking-wide">
                                Daily Briefing • {briefing.dayOfWeek} ({briefing.date})
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setShowBriefingBanner(false)}
                            className="p-1 rounded-lg hover:bg-white/20 cursor-pointer"
                        >
                            <X className="w-3.5 h-3.5" />
                        </button>
                    </div>
                    <div className="p-4 space-y-3 text-xs text-slate-700 max-h-72 overflow-y-auto">
                        <div>
                            <p className="font-bold text-slate-900 flex items-center gap-1.5 mb-1">
                                <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                                Today&apos;s Classes ({briefing.todayClasses.length})
                            </p>
                            {briefing.todayClasses.length === 0 ? (
                                <p className="text-slate-400 italic">No scheduled classes for today.</p>
                            ) : (
                                <ul className="space-y-1">
                                    {briefing.todayClasses.map((c, idx) => (
                                        <li key={idx} className="flex items-center justify-between bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-100">
                                            <span className={`font-semibold truncate ${c.isOnLeaveToday ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                                                {c.className}
                                            </span>
                                            <span className="font-mono text-[11px] text-indigo-700 shrink-0 ml-2">
                                                {c.isOnLeaveToday ? 'On Leave' : `${c.startTime} - ${c.endTime}`}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                            <span className="inline-flex items-center gap-1.5 text-slate-600">
                                <Bell className="w-3.5 h-3.5 text-amber-500" />
                                Unread alerts: <strong>{briefing.unreadNotifications.count}</strong>
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-slate-600">
                                <BookOpen className="w-3.5 h-3.5 text-emerald-600" />
                                Pending grading: <strong>{briefing.ungradedHomeworks.reduce((s, h) => s + h.ungradedCount, 0)}</strong>
                            </span>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                                type="button"
                                onClick={() => {
                                    setShowBriefingBanner(false);
                                    setIsOpen(true);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] cursor-pointer"
                            >
                                Ask {agentName}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Main Expandable Chat Drawer */}
            {isOpen && (
                <div className="w-[92vw] sm:w-[420px] h-[560px] max-h-[82vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200">
                    {/* Header */}
                    <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 px-4 py-3 text-white flex items-center justify-between shrink-0">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-indigo-500/30 border border-indigo-400/40 flex items-center justify-center shrink-0">
                                <Bot className="w-4 h-4 text-indigo-200" />
                            </div>
                            <div className="min-w-0">
                                <h3 className="text-sm font-bold truncate">{agentName}</h3>
                                <p className="text-[10px] text-indigo-200/80">
                                    {isEnabled ? 'Personal AI Teaching Assistant' : 'Agent Disabled in Settings'}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-1 relative">
                            <button
                                type="button"
                                onClick={handleForceBriefing}
                                title="Today's Summary"
                                className="p-1.5 rounded-lg hover:bg-white/10 text-amber-300 transition-colors cursor-pointer"
                            >
                                <Sun className="w-4 h-4" />
                            </button>
                            <button
                                type="button"
                                onClick={handleNewChat}
                                title="New Chat"
                                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-200 transition-colors cursor-pointer"
                            >
                                <Plus className="w-4 h-4" />
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowHistoryDropdown((v) => !v)}
                                title="Chat History"
                                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-200 transition-colors cursor-pointer"
                            >
                                <History className="w-4 h-4" />
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setIsOpen(false);
                                    router.push(`/dashboard/hub/${hubId}/ai_agent`);
                                }}
                                title="AI Agent Settings"
                                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-200 transition-colors cursor-pointer"
                            >
                                <Settings className="w-4 h-4" />
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsOpen(false)}
                                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 transition-colors cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>

                            {showHistoryDropdown && (
                                <div className="absolute right-0 top-10 w-64 bg-white text-slate-800 rounded-xl shadow-xl border border-slate-200 py-1.5 z-50 max-h-64 overflow-y-auto">
                                    <div className="px-3 py-1 text-[10px] font-bold uppercase text-slate-400 border-b border-slate-100">
                                        Conversation History
                                    </div>
                                    {conversations.length === 0 ? (
                                        <p className="px-3 py-3 text-xs text-slate-400 text-center">No conversations yet</p>
                                    ) : (
                                        conversations.map((c) => (
                                            <div
                                                key={c.conversationId}
                                                onClick={() => handleSelectConversation(c.conversationId)}
                                                className={`flex items-center justify-between px-3 py-2 text-xs cursor-pointer hover:bg-indigo-50 ${
                                                    activeConvId === c.conversationId ? 'bg-indigo-50 font-bold text-indigo-700' : ''
                                                }`}
                                            >
                                                <span className="truncate pr-2">{c.title}</span>
                                                <button
                                                    type="button"
                                                    onClick={(e) => handleDeleteConversation(c.conversationId, e)}
                                                    className="text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            </div>
                                        ))
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Inline Daily Briefing inside drawer if active */}
                    {showBriefingBanner && briefing && (
                        <div className="bg-indigo-50/80 border-b border-indigo-200 px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 shrink-0">
                            <div className="min-w-0">
                                <p className="font-bold text-indigo-900 truncate">
                                    Today ({briefing.dayOfWeek}): {briefing.todayClasses.length} class(es) • {briefing.unreadNotifications.count} unread • {briefing.ungradedHomeworks.reduce((s, h) => s + h.ungradedCount, 0)} ungraded
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowBriefingBanner(false)}
                                className="text-indigo-500 hover:text-indigo-800 cursor-pointer shrink-0"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    )}

                    {/* Messages Body */}
                    <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/70">
                        {messages.length === 0 ? (
                            <div className="h-full flex flex-col items-center justify-center text-center px-3 space-y-4">
                                <div className="w-12 h-12 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center">
                                    <Sparkles className="w-6 h-6" />
                                </div>
                                <div>
                                    <p className="text-sm font-bold text-slate-800">Hello! I am {agentName}</p>
                                    <p className="text-xs text-slate-500 mt-1">
                                        I can check your teaching schedule, ungraded homework, unread notifications, trigger AI auto-grading, or draft leave requests based on your enabled permissions.
                                    </p>
                                </div>
                            </div>
                        ) : (
                            messages.map((m) => (
                                <div
                                    key={m.id}
                                    className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                                >
                                    <div
                                        className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed space-y-2 ${
                                            m.role === 'user'
                                                ? 'bg-indigo-600 text-white rounded-br-sm'
                                                : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm shadow-2xs'
                                        }`}
                                    >
                                        {Array.isArray(m.parts) &&
                                            m.parts.map((part: any, idx: number) => {
                                                if (part.type === 'text') {
                                                    if (m.role === 'user') {
                                                        const displayUserText = String(part.text || '').replace(
                                                            /\n\n\[(Attached (?:Assignment|Answer Key) File: [^\]]+)\][\s\S]*$/,
                                                            '\n📎 $1'
                                                        );
                                                        return (
                                                            <div key={idx} className="whitespace-pre-wrap break-words">
                                                                {displayUserText}
                                                            </div>
                                                        );
                                                    }
                                                    return <MarkdownMessage key={idx} content={part.text} />;
                                                }

                                                // Tool UI Cards: Draft Create Homework
                                                if (part.type === 'tool-draftCreateHomework' && part.state === 'output-available' && part.output?.requiresConfirmation) {
                                                    const draft = part.output.draft;
                                                    const callId = part.toolCallId || `hw-create-${idx}`;
                                                    const isConfirmed = Boolean(confirmedDrafts[callId]);
                                                    const activeDueDate = draftDueDates[callId] ?? draft.dueDate;
                                                    const activeAnswerKey = draftAnswerKeys[callId] ?? draft.answerKeyHtml;
                                                    const contentPreview = String(draft.contentHtml || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

                                                    return (
                                                        <div key={idx} className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-slate-800 space-y-2">
                                                            <div className="flex items-center gap-1.5 font-bold text-indigo-900">
                                                                <BookOpen className="w-4 h-4 text-indigo-600" />
                                                                <span>Confirm New Homework</span>
                                                            </div>
                                                            <div className="text-[11px] space-y-1 text-slate-700">
                                                                <div><strong>Title:</strong> {draft.title}</div>
                                                                <div className="line-clamp-3">
                                                                    <strong>Content:</strong> {contentPreview || '(Empty)'}
                                                                </div>
                                                                <div className="flex items-center justify-between gap-2">
                                                                    <span>
                                                                        <strong>Answer Key:</strong>{' '}
                                                                        {activeAnswerKey ? 'Included' : 'Not set'}
                                                                    </span>
                                                                    {!isConfirmed && !activeAnswerKey && (
                                                                        <button
                                                                            type="button"
                                                                            disabled={generatingKeyForCallId === callId}
                                                                            onClick={() => handleGenerateKeyForDraft(callId, draft.contentHtml)}
                                                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-100 hover:bg-purple-200 text-purple-800 font-semibold text-[10px] cursor-pointer disabled:opacity-50"
                                                                        >
                                                                            {generatingKeyForCallId === callId ? (
                                                                                <Loader2 className="w-3 h-3 animate-spin" />
                                                                            ) : (
                                                                                <Wand2 className="w-3 h-3" />
                                                                            )}
                                                                            AI Generate Key
                                                                        </button>
                                                                    )}
                                                                </div>
                                                                {draft.targetClass && (
                                                                    <>
                                                                        <div><strong>Assign to Class:</strong> {draft.targetClass.name}</div>
                                                                        <div className="flex items-center gap-2 pt-0.5">
                                                                            <strong>Due Date:</strong>
                                                                            <input
                                                                                type="date"
                                                                                disabled={isConfirmed}
                                                                                value={activeDueDate}
                                                                                onChange={(e) => setDraftDueDates((prev) => ({ ...prev, [callId]: e.target.value }))}
                                                                                className="px-2 py-0.5 rounded border border-indigo-200 bg-white text-[11px]"
                                                                            />
                                                                        </div>
                                                                    </>
                                                                )}
                                                            </div>
                                                            {isConfirmed ? (
                                                                <div className="flex items-center justify-between gap-2 pt-1">
                                                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-lg">
                                                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                                                        {draft.targetClass ? 'Created & Assigned!' : 'Created in Library!'}
                                                                    </span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => router.push(`/dashboard/hub/${hubId}/homework_list`)}
                                                                        className="text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer"
                                                                    >
                                                                        Open Library →
                                                                    </button>
                                                                </div>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    disabled={submittingDraftId === callId}
                                                                    onClick={() => handleConfirmCreateHomework(callId, draft)}
                                                                    className="w-full py-1.5 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                                                >
                                                                    {submittingDraftId === callId && <Loader2 className="w-3 h-3 animate-spin" />}
                                                                    {draft.targetClass ? 'Confirm & Create + Assign' : 'Confirm & Create Homework'}
                                                                </button>
                                                            )}
                                                        </div>
                                                    );
                                                }

                                                // Tool UI Cards: Draft Assign Homework
                                                if (part.type === 'tool-draftAssignHomework' && part.state === 'output-available' && part.output?.requiresConfirmation) {
                                                    const draft = part.output.draft;
                                                    const callId = part.toolCallId || `hw-assign-${idx}`;
                                                    const isConfirmed = Boolean(confirmedDrafts[callId]);
                                                    const activeDueDate = draftDueDates[callId] ?? draft.dueDate;

                                                    return (
                                                        <div key={idx} className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-slate-800 space-y-2">
                                                            <div className="flex items-center gap-1.5 font-bold text-emerald-900">
                                                                <BookOpen className="w-4 h-4 text-emerald-600" />
                                                                <span>Confirm Homework Assignment</span>
                                                            </div>
                                                            <div className="text-[11px] space-y-1 text-slate-700">
                                                                <div><strong>Homework:</strong> {draft.homeworkTitle}</div>
                                                                <div><strong>Class:</strong> {draft.className}</div>
                                                                <div className="flex items-center gap-2 pt-0.5">
                                                                    <strong>Due Date:</strong>
                                                                    <input
                                                                        type="date"
                                                                        disabled={isConfirmed}
                                                                        value={activeDueDate}
                                                                        onChange={(e) => setDraftDueDates((prev) => ({ ...prev, [callId]: e.target.value }))}
                                                                        className="px-2 py-0.5 rounded border border-emerald-200 bg-white text-[11px]"
                                                                    />
                                                                </div>
                                                            </div>
                                                            {isConfirmed ? (
                                                                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-lg">
                                                                    <CheckCircle2 className="w-3.5 h-3.5" /> Assigned to {draft.className}!
                                                                </div>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    disabled={submittingDraftId === callId}
                                                                    onClick={() => handleConfirmAssignHomework(callId, draft)}
                                                                    className="w-full py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                                                >
                                                                    {submittingDraftId === callId && <Loader2 className="w-3 h-3 animate-spin" />}
                                                                    Confirm &amp; Assign Homework
                                                                </button>
                                                            )}
                                                        </div>
                                                    );
                                                }

                                                // Tool UI Cards
                                                if (part.type === 'tool-draftLeaveRequest' && part.state === 'output-available' && part.output?.requiresConfirmation) {
                                                    const draft = part.output.draft;
                                                    const callId = part.toolCallId || `draft-${idx}`;
                                                    const isConfirmed = Boolean(confirmedDrafts[callId]);

                                                    return (
                                                        <div key={idx} className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-slate-800 space-y-2">
                                                            <div className="flex items-center gap-1.5 font-bold text-amber-900">
                                                                <CalendarOff className="w-4 h-4 text-amber-600" />
                                                                <span>Confirm Leave Request</span>
                                                            </div>
                                                            <div className="text-[11px] space-y-0.5 text-slate-700">
                                                                <div><strong>Class:</strong> {draft.className}</div>
                                                                <div><strong>Date:</strong> {draft.leaveDate} ({draft.dayOfWeek}) • {draft.startTime} - {draft.endTime}</div>
                                                                <div><strong>Plan:</strong> {draft.compensationType === 'ExtendCycle' ? 'Extend Current Cycle (+1 Session)' : 'Propose Makeup Session'}</div>
                                                                <div><strong>Reason:</strong> {draft.reason}</div>
                                                            </div>
                                                            {isConfirmed ? (
                                                                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-lg">
                                                                    <CheckCircle2 className="w-3.5 h-3.5" /> Leave request submitted!
                                                                </div>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    disabled={submittingDraftId === callId}
                                                                    onClick={() => handleConfirmLeaveDraft(callId, draft)}
                                                                    className="w-full py-1.5 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                                                >
                                                                    {submittingDraftId === callId && <Loader2 className="w-3 h-3 animate-spin" />}
                                                                    Confirm &amp; Submit Leave Request
                                                                </button>
                                                            )}
                                                        </div>
                                                    );
                                                }

                                                if (typeof part.type === 'string' && part.type.startsWith('tool-')) {
                                                    const toolLabel = part.type.replace('tool-', '');
                                                    const friendlyLabel = TOOL_DISPLAY_LABELS[toolLabel] || toolLabel;
                                                    return (
                                                        <div key={idx} className="px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px] text-slate-600 flex items-center gap-1.5">
                                                            {part.state === 'output-available' ? (
                                                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                                            ) : (
                                                                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600 shrink-0" />
                                                            )}
                                                            <span className="truncate font-medium">{friendlyLabel}</span>
                                                        </div>
                                                    );
                                                }

                                                return null;
                                            })}
                                    </div>
                                </div>
                            ))
                        )}
                        {error && (
                            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                                {error.message || 'An error occurred while chatting with Copilot.'}
                            </div>
                        )}
                        <div ref={messagesEndRef} />
                    </div>

                    {/* Persistent Quick Prompts */}
                    <div className="px-3 py-2 bg-slate-50/90 border-t border-slate-200/80 flex items-center gap-1.5 overflow-x-auto shrink-0">
                        {quickPrompts.map((q) => (
                            <button
                                key={q}
                                type="button"
                                disabled={!isEnabled || isStreaming}
                                onClick={() => handleSend(q)}
                                className="shrink-0 px-2.5 py-1 rounded-full bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-[11px] font-medium text-slate-700 whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                            >
                                {q}
                            </button>
                        ))}
                    </div>

                    {/* Attached File Preview Chip */}
                    {attachedFile && (
                        <div className="px-3 py-1.5 bg-indigo-50 border-t border-indigo-200 flex items-center justify-between gap-2 text-[11px] shrink-0">
                            <div className="flex items-center gap-1.5 min-w-0 text-indigo-800 font-semibold">
                                <FileText className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                <span className="truncate">
                                    {attachedFile.fileName} ({attachedFile.purpose === 'answer_key' ? 'Answer Key' : 'Assignment'})
                                </span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setAttachedFile(null)}
                                className="p-0.5 rounded hover:bg-indigo-100 text-indigo-700 cursor-pointer"
                                title="Remove attachment"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    )}

                    {/* Input Footer */}
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            handleSend();
                        }}
                        className="p-3 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0"
                    >
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".docx,.pdf,.txt,.png,.jpg,.jpeg"
                            onChange={handleFileUpload}
                            className="hidden"
                        />
                        <button
                            type="button"
                            disabled={!isEnabled || isStreaming || uploadingFile}
                            onClick={() => fileInputRef.current?.click()}
                            title="Attach assignment or answer key (.docx, .pdf, .txt, image)"
                            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors disabled:opacity-40 cursor-pointer"
                        >
                            {uploadingFile ? (
                                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                            ) : (
                                <Paperclip className="w-4 h-4" />
                            )}
                        </button>
                        <input
                            type="text"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            disabled={!isEnabled || isStreaming}
                            placeholder={isEnabled ? `Ask ${agentName}...` : 'Agent is disabled in Settings'}
                            className="flex-1 px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
                        />
                        <button
                            type="submit"
                            disabled={!isEnabled || isStreaming || (!input.trim() && !attachedFile)}
                            className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white transition-colors disabled:opacity-40 cursor-pointer"
                        >
                            {isStreaming ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                        </button>
                    </form>
                </div>
            )}

            {/* Floating Launcher Button */}
            <button
                type="button"
                onClick={() => setIsOpen((v) => !v)}
                className="group relative flex items-center gap-2.5 px-4 py-3 rounded-full bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white shadow-xl shadow-indigo-600/30 transition-all hover:scale-105 active:scale-95 cursor-pointer"
                title="Open ClassHub Copilot"
            >
                <Bot className="w-5 h-5" />
                <span className="text-xs font-bold hidden sm:inline">{agentName}</span>
                {showBriefingBanner && (
                    <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-amber-400 border-2 border-white animate-pulse" />
                )}
            </button>
        </div>
    );
}
