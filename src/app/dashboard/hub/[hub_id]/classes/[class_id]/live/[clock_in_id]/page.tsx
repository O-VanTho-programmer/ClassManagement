'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import api from '@/lib/axios';
import { useAlert } from '@/components/AlertProvider/AlertContext';
import LoadingState from '@/components/QueryState/LoadingState';
import {
    ArrowLeft,
    CheckCircle2,
    Circle,
    Copy,
    ExternalLink,
    Loader2,
    Pause,
    Play,
    Save,
    Square,
    Trash2,
    Upload,
    Video,
} from 'lucide-react';

interface LiveSession {
    clockInId: number;
    classId: number;
    className: string;
    subject: string | null;
    teacherName: string;
    sessionDate: string;
    dayOfWeek: string;
    sessionStartTime: string;
    sessionEndTime: string;
    isOnline: boolean;
    meetingProvider: string | null;
    meetingUrl: string | null;
    recordingUrl: string | null;
    recordingDurationSec: number | null;
    recordedAt: string | null;
}

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

function formatTimer(totalSec: number): string {
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function OnlineSessionStudioPage() {
    const { hub_id, class_id, clock_in_id } = useParams();
    const { showAlert } = useAlert();

    const [loading, setLoading] = useState(true);
    const [session, setSession] = useState<LiveSession | null>(null);

    // Recorder state
    const [isRecording, setIsRecording] = useState(false);
    const [isPaused, setIsPaused] = useState(false);
    const [elapsedSec, setElapsedSec] = useState(0);
    const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [previewDuration, setPreviewDuration] = useState(0);
    const [uploading, setUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);

    const recorderRef = useRef<MediaRecorder | null>(null);
    const chunksRef = useRef<Blob[]>([]);
    const streamsRef = useRef<MediaStream[]>([]);
    const audioCtxRef = useRef<AudioContext | null>(null);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const elapsedRef = useRef(0);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const fetchSession = useCallback(async () => {
        try {
            const res = await api.get(`/hub/${hub_id}/clock-in/${clock_in_id}`);
            setSession(res.data?.session || null);
        } catch (err: any) {
            showAlert(err?.response?.data?.message || 'Failed to load online session.', 'error');
        } finally {
            setLoading(false);
        }
    }, [hub_id, clock_in_id, showAlert]);

    useEffect(() => {
        fetchSession();
    }, [fetchSession]);

    const cleanupStreams = useCallback(() => {
        streamsRef.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
        streamsRef.current = [];
        if (audioCtxRef.current) {
            audioCtxRef.current.close().catch(() => {});
            audioCtxRef.current = null;
        }
        if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
        }
    }, []);

    useEffect(() => {
        return () => {
            cleanupStreams();
        };
    }, [cleanupStreams]);

    useEffect(() => {
        return () => {
            if (previewUrl) URL.revokeObjectURL(previewUrl);
        };
    }, [previewUrl]);

    const handleStartRecording = async () => {
        try {
            const displayStream = await navigator.mediaDevices.getDisplayMedia({
                video: true,
                audio: true,
            });
            streamsRef.current.push(displayStream);

            let micStream: MediaStream | null = null;
            try {
                micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
                streamsRef.current.push(micStream);
            } catch {
                showAlert('Microphone not available. Recording tab audio only.', 'warning');
            }

            // Mix tab audio + microphone via Web Audio API
            const audioCtx = new AudioContext();
            audioCtxRef.current = audioCtx;
            const destination = audioCtx.createMediaStreamDestination();
            let hasAudio = false;

            if (displayStream.getAudioTracks().length > 0) {
                audioCtx.createMediaStreamSource(displayStream).connect(destination);
                hasAudio = true;
            }
            if (micStream && micStream.getAudioTracks().length > 0) {
                audioCtx.createMediaStreamSource(micStream).connect(destination);
                hasAudio = true;
            }

            const tracks: MediaStreamTrack[] = [...displayStream.getVideoTracks()];
            if (hasAudio) tracks.push(...destination.stream.getAudioTracks());
            const mixedStream = new MediaStream(tracks);

            const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
                ? 'video/webm;codecs=vp9,opus'
                : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
                ? 'video/webm;codecs=vp8,opus'
                : 'video/webm';

            const recorder = new MediaRecorder(mixedStream, {
                mimeType,
                videoBitsPerSecond: 1_200_000,
            });
            chunksRef.current = [];
            recorder.ondataavailable = (e) => {
                if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
            };
            recorder.onstop = () => {
                const blob = new Blob(chunksRef.current, { type: 'video/webm' });
                setPreviewDuration(elapsedRef.current);
                setPreviewBlob(blob);
                setPreviewUrl((prev) => {
                    if (prev) URL.revokeObjectURL(prev);
                    return URL.createObjectURL(blob);
                });
                setIsRecording(false);
                setIsPaused(false);
                cleanupStreams();
            };

            displayStream.getVideoTracks()[0].onended = () => {
                if (recorder.state !== 'inactive') recorder.stop();
            };

            recorderRef.current = recorder;
            recorder.start(1000);

            elapsedRef.current = 0;
            setElapsedSec(0);
            setPreviewBlob(null);
            setPreviewUrl(null);
            setIsRecording(true);
            setIsPaused(false);

            timerRef.current = setInterval(() => {
                if (recorderRef.current?.state === 'recording') {
                    elapsedRef.current += 1;
                    setElapsedSec(elapsedRef.current);
                }
            }, 1000);
        } catch (err: any) {
            cleanupStreams();
            if (err?.name !== 'NotAllowedError') {
                showAlert('Unable to start recording. Please use Chrome or Edge.', 'error');
            }
        }
    };

    const handlePauseResume = () => {
        const rec = recorderRef.current;
        if (!rec) return;
        if (rec.state === 'recording') {
            rec.pause();
            setIsPaused(true);
        } else if (rec.state === 'paused') {
            rec.resume();
            setIsPaused(false);
        }
    };

    const handleStopRecording = () => {
        const rec = recorderRef.current;
        if (rec && rec.state !== 'inactive') rec.stop();
    };

    const handleDiscard = () => {
        setPreviewBlob(null);
        setPreviewUrl(null);
        setPreviewDuration(0);
        setUploadProgress(0);
    };

    const uploadToCloudinary = async (fileOrBlob: Blob, durationSec: number) => {
        if (fileOrBlob.size > MAX_UPLOAD_BYTES) {
            showAlert('Video is larger than 100 MB (Cloudinary free plan limit).', 'error');
            return;
        }

        setUploading(true);
        setUploadProgress(0);
        try {
            const sigRes = await api.post(`/hub/${hub_id}/clock-in/${clock_in_id}/recording_signature`);
            const p = sigRes.data?.uploadParams;
            if (!p) throw new Error('Missing upload signature.');

            const formData = new FormData();
            formData.append('file', fileOrBlob);
            formData.append('api_key', p.apiKey);
            formData.append('timestamp', String(p.timestamp));
            formData.append('folder', p.folder);
            formData.append('signature', p.signature);

            const cloudResult: any = await new Promise((resolve, reject) => {
                const xhr = new XMLHttpRequest();
                xhr.open('POST', `https://api.cloudinary.com/v1_1/${p.cloudName}/video/upload`);
                xhr.upload.onprogress = (e) => {
                    if (e.lengthComputable) {
                        setUploadProgress(Math.round((e.loaded / e.total) * 100));
                    }
                };
                xhr.onload = () => {
                    try {
                        const json = JSON.parse(xhr.responseText);
                        if (xhr.status >= 200 && xhr.status < 300) resolve(json);
                        else reject(new Error(json?.error?.message || 'Cloudinary upload failed.'));
                    } catch {
                        reject(new Error('Cloudinary upload failed.'));
                    }
                };
                xhr.onerror = () => reject(new Error('Network error while uploading to Cloudinary.'));
                xhr.send(formData);
            });

            const finalDuration = Math.round(Number(cloudResult.duration) || durationSec || 0);
            await api.patch(`/hub/${hub_id}/clock-in/${clock_in_id}/recording`, {
                recordingUrl: cloudResult.secure_url,
                recordingPublicId: cloudResult.public_id,
                recordingDurationSec: finalDuration,
            });

            showAlert('Recording saved to Cloudinary successfully!', 'success');
            handleDiscard();
            await fetchSession();
        } catch (err: any) {
            showAlert(err?.response?.data?.message || err?.message || 'Failed to save recording.', 'error');
        } finally {
            setUploading(false);
        }
    };

    const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (!file.type.startsWith('video/')) {
            showAlert('Please select a valid video file (.mp4, .webm, .mov).', 'error');
            return;
        }
        await uploadToCloudinary(file, 0);
    };

    const handleCopy = async (url: string) => {
        try {
            await navigator.clipboard.writeText(url);
            showAlert('Meeting link copied to clipboard.', 'success');
        } catch {
            showAlert('Failed to copy link.', 'error');
        }
    };

    if (loading) return <LoadingState fullScreen message="Loading online session..." />;

    if (!session) {
        return (
            <div className="p-10 text-center text-sm text-slate-500">
                Session not found.{' '}
                <Link href={`/dashboard/hub/${hub_id}/classes/${class_id}`} className="text-indigo-600 underline">
                    Back to class
                </Link>
            </div>
        );
    }

    return (
        <div className="space-y-6 pb-10 max-w-4xl">
            <div className="space-y-1">
                <Link
                    href={`/dashboard/hub/${hub_id}/classes/${class_id}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to Class Details
                </Link>
                <h1 className="text-2xl font-bold text-slate-900">Online Session &amp; Recording Studio</h1>
                <p className="text-sm text-slate-600">
                    {session.className} · {session.sessionDate} ({session.dayOfWeek}) · {session.sessionStartTime} -{' '}
                    {session.sessionEndTime}
                </p>
            </div>

            {/* Meeting Launch Card (opens directly, no iframe) */}
            <section className="bg-white rounded-xl border border-slate-200 shadow-2xs p-6 space-y-4">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Video className="w-5 h-5 text-indigo-600" />
                    Online Classroom Meeting
                </h2>
                {session.meetingUrl ? (
                    <>
                        <p className="font-mono text-xs text-slate-600 break-all bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                            {session.meetingUrl}
                        </p>
                        <div className="flex flex-wrap gap-2.5">
                            <a
                                href={session.meetingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
                            >
                                <ExternalLink className="w-4 h-4" />
                                Open Meeting in New Tab
                            </a>
                            <button
                                type="button"
                                onClick={() => handleCopy(session.meetingUrl as string)}
                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer"
                            >
                                <Copy className="w-4 h-4" />
                                Copy Join Link
                            </button>
                        </div>
                    </>
                ) : (
                    <p className="text-sm text-slate-500">
                        This session was clocked in without an online classroom. You can still upload a recording below.
                    </p>
                )}
            </section>

            {/* Recorder Card */}
            <section className="bg-white rounded-xl border border-slate-200 shadow-2xs p-6 space-y-4">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Circle className="w-4 h-4 text-rose-600 fill-rose-600" />
                    Session Recorder
                </h2>
                <ol className="list-decimal pl-5 text-xs text-slate-600 space-y-1">
                    <li>Click <strong>Start Recording</strong> and choose the <strong>meeting browser tab</strong>.</li>
                    <li>Tick <strong>Share tab audio</strong> so student voices are captured (your microphone is mixed in automatically).</li>
                    <li>When class ends, click <strong>Stop</strong>, then <strong>Save Recording to Cloudinary</strong>.</li>
                </ol>

                {!isRecording && !previewBlob && !uploading && (
                    <div className="flex flex-wrap gap-2.5">
                        <button
                            type="button"
                            onClick={handleStartRecording}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
                        >
                            <Circle className="w-4 h-4 fill-current" />
                            Start Recording
                        </button>
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer"
                        >
                            <Upload className="w-4 h-4" />
                            Upload Video File
                        </button>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="video/mp4,video/webm,video/quicktime,video/*"
                            className="hidden"
                            onChange={handleFileSelected}
                        />
                    </div>
                )}

                {isRecording && (
                    <div className="flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-sm font-bold font-mono">
                            <span className={`w-2.5 h-2.5 rounded-full bg-rose-600 ${isPaused ? '' : 'animate-pulse'}`} />
                            {isPaused ? 'PAUSED' : 'REC'} {formatTimer(elapsedSec)}
                        </span>
                        <button
                            type="button"
                            onClick={handlePauseResume}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                        >
                            {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                            {isPaused ? 'Resume' : 'Pause'}
                        </button>
                        <button
                            type="button"
                            onClick={handleStopRecording}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                        >
                            <Square className="w-3.5 h-3.5" />
                            Stop &amp; Preview
                        </button>
                    </div>
                )}

                {previewBlob && previewUrl && !uploading && (
                    <div className="space-y-3">
                        <video src={previewUrl} controls className="w-full max-h-80 rounded-lg bg-black" />
                        <p className="text-xs text-slate-500">
                            Duration {formatTimer(previewDuration)} · {(previewBlob.size / (1024 * 1024)).toFixed(1)} MB
                        </p>
                        <div className="flex flex-wrap gap-2.5">
                            <button
                                type="button"
                                onClick={() => uploadToCloudinary(previewBlob, previewDuration)}
                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
                            >
                                <Save className="w-4 h-4" />
                                Save Recording to Cloudinary
                            </button>
                            <button
                                type="button"
                                onClick={handleDiscard}
                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer"
                            >
                                <Trash2 className="w-4 h-4" />
                                Discard
                            </button>
                        </div>
                    </div>
                )}

                {uploading && (
                    <div className="space-y-2">
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                            Uploading to Cloudinary... {uploadProgress}%
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                            <div
                                className="h-full bg-indigo-600 transition-all"
                                style={{ width: `${uploadProgress}%` }}
                            />
                        </div>
                    </div>
                )}
            </section>

            {/* Saved Recording */}
            {session.recordingUrl && (
                <section className="bg-white rounded-xl border border-emerald-200 shadow-2xs p-6 space-y-3">
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                        Saved Class Recording
                    </h2>
                    <video src={session.recordingUrl} controls className="w-full max-h-96 rounded-lg bg-black" />
                    <p className="text-xs text-slate-500">
                        {session.recordingDurationSec ? `Duration ${formatTimer(session.recordingDurationSec)} · ` : ''}
                        Saved {session.recordedAt || ''}{' '}
                        <a
                            href={session.recordingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-indigo-600 underline ml-1"
                        >
                            Open / Download
                        </a>
                    </p>
                </section>
            )}
        </div>
    );
}
