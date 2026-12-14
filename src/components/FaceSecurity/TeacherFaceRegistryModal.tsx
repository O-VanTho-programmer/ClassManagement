'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { loadModelFaceApi, tinyFaceDetectorOptions } from '@/utils/face-recognition/loadModelFaceApi';
import { startVideo } from '@/utils/face-recognition/startVideoCamera';
import * as faceapi from 'face-api.js';
import api from '@/lib/axios';
import { AlertTriangle, Camera, CheckCircle, Loader2, ScanFace, Upload, X } from 'lucide-react';
import { useAlert } from '../AlertProvider/AlertContext';

export interface TeacherFaceItem {
    id: number;
    name: string;
    email: string;
    role_hub?: string;
    is_registered: boolean;
    face_img_url: string | null;
}

type TeacherFaceRegistryModalProps = {
    teacher: TeacherFaceItem | null;
    hubId: string;
    isOpen: boolean;
    onClose: () => void;
    onSuccess: () => void;
};

export default function TeacherFaceRegistryModal({
    teacher,
    hubId,
    isOpen,
    onClose,
    onSuccess,
}: TeacherFaceRegistryModalProps) {
    const { showAlert } = useAlert();

    const [mode, setMode] = useState<'webcam' | 'upload'>('webcam');
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [capturedBase64, setCapturedBase64] = useState<string | null>(null);
    const [descriptor, setDescriptor] = useState<Float32Array | null>(null);

    const [isModelLoaded, setIsModelLoaded] = useState(false);
    const [isDetecting, setIsDetecting] = useState(false);
    const [isRegistering, setIsRegistering] = useState(false);
    const [statusMessage, setStatusMessage] = useState('Initializing AI...');
    const [statusType, setStatusType] = useState<'loading' | 'success' | 'error' | 'idle'>('loading');

    const imgRef = useRef<HTMLImageElement>(null);
    const videoRef = useRef<HTMLVideoElement>(null);
    const streamRef = useRef<MediaStream | null>(null);

    const cleanupCamera = useCallback(() => {
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
        }
        if (videoRef.current?.srcObject) {
            (videoRef.current.srcObject as MediaStream).getTracks().forEach((t) => t.stop());
            videoRef.current.srcObject = null;
        }
    }, []);

    useEffect(() => {
        if (!isOpen) {
            cleanupCamera();
            setPreviewUrl(null);
            setCapturedBase64(null);
            setDescriptor(null);
            setStatusType('idle');
            setStatusMessage('');
            return;
        }

        const init = async () => {
            setStatusType('loading');
            setStatusMessage('Loading Face Recognition Models...');
            const ok = await loadModelFaceApi();
            if (ok) {
                setIsModelLoaded(true);
                setStatusType('idle');
                setStatusMessage(
                    mode === 'webcam'
                        ? 'Position your face in the camera frame and click Capture & Scan.'
                        : 'Upload a clear front-facing photo (JPG or PNG).'
                );
            } else {
                setStatusType('error');
                setStatusMessage('Failed to load AI models. Please refresh.');
            }
        };
        init();
    }, [isOpen, cleanupCamera]);

    // Start/stop webcam stream based on active tab
    useEffect(() => {
        if (!isOpen || !isModelLoaded || mode !== 'webcam' || previewUrl) {
            cleanupCamera();
            return;
        }

        let cancelled = false;
        const initCam = async () => {
            try {
                const stream = await startVideo(videoRef);
                if (cancelled) {
                    stream?.getTracks().forEach((t) => t.stop());
                    return;
                }
                streamRef.current = stream;
            } catch {
                if (!cancelled) {
                    setStatusType('error');
                    setStatusMessage('Camera unavailable or permission denied. You can switch to Photo Upload.');
                }
            }
        };
        initCam();
        return () => {
            cancelled = true;
            cleanupCamera();
        };
    }, [isOpen, isModelLoaded, mode, previewUrl, cleanupCamera]);

    if (!isOpen || !teacher) return null;

    const handleSwitchMode = (nextMode: 'webcam' | 'upload') => {
        setMode(nextMode);
        setPreviewUrl(null);
        setCapturedBase64(null);
        setDescriptor(null);
        if (isModelLoaded) {
            setStatusType('idle');
            setStatusMessage(
                nextMode === 'webcam'
                    ? 'Position your face in the camera frame and click Capture & Scan.'
                    : 'Upload a clear front-facing photo (JPG or PNG).'
            );
        }
    };

    const handleCaptureWebcam = async () => {
        if (!videoRef.current || !isModelLoaded) return;
        setIsDetecting(true);
        setStatusType('loading');
        setStatusMessage('Capturing & scanning face...');

        try {
            const video = videoRef.current;
            const canvas = document.createElement('canvas');
            canvas.width = video.videoWidth || 640;
            canvas.height = video.videoHeight || 480;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('Canvas unavailable');
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

            const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
            const detection = await faceapi
                .detectSingleFace(canvas, tinyFaceDetectorOptions())
                .withFaceLandmarks()
                .withFaceDescriptor();

            if (detection) {
                cleanupCamera();
                setPreviewUrl(dataUrl);
                setCapturedBase64(dataUrl);
                setDescriptor(detection.descriptor);
                setStatusType('success');
                setStatusMessage('Face detected successfully! Click Confirm Registration to save.');
            } else {
                setStatusType('error');
                setStatusMessage('No face detected. Ensure good lighting and look directly at the camera.');
            }
        } catch (err) {
            console.error(err);
            setStatusType('error');
            setStatusMessage('Error capturing from webcam.');
        } finally {
            setIsDetecting(false);
        }
    };

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        setDescriptor(null);
        const reader = new FileReader();
        reader.onload = () => {
            const base64 = reader.result as string;
            setPreviewUrl(base64);
            setCapturedBase64(base64);
        };
        reader.readAsDataURL(file);
    };

    const handleImageLoad = async () => {
        if (!imgRef.current || !isModelLoaded || mode !== 'upload') return;

        setStatusType('loading');
        setStatusMessage('Detecting face...');
        setIsDetecting(true);

        try {
            const detection = await faceapi
                .detectSingleFace(imgRef.current, tinyFaceDetectorOptions())
                .withFaceLandmarks()
                .withFaceDescriptor();

            if (detection) {
                setDescriptor(detection.descriptor);
                setStatusType('success');
                setStatusMessage('Face detected successfully!');
            } else {
                setDescriptor(null);
                setStatusType('error');
                setStatusMessage('No face found. Please upload a clearer photo.');
            }
        } catch (error) {
            console.error(error);
            setStatusType('error');
            setStatusMessage('Error during face detection.');
        } finally {
            setIsDetecting(false);
        }
    };

    const handleSubmit = async () => {
        if (!descriptor) return;
        setIsRegistering(true);
        try {
            const res = await api.post('/face_recognition/register_teacher', {
                image: capturedBase64,
                descriptor: JSON.stringify(Array.from(descriptor)),
                user_id: teacher.id,
                hub_id: hubId,
            });
            if (res.status === 200) {
                showAlert(`Face ID registered for ${teacher.name}`, 'success');
                cleanupCamera();
                onSuccess();
                onClose();
            }
        } catch (err: any) {
            setStatusType('error');
            setStatusMessage(err?.response?.data?.message || 'Failed to save Teacher Face ID.');
        } finally {
            setIsRegistering(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
                {/* Header */}
                <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-white">
                    <div>
                        <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                            <ScanFace className="text-indigo-600 w-5 h-5" />
                            Teacher Face ID Registration
                        </h2>
                        <p className="text-xs text-gray-500 mt-0.5">
                            Teacher: <span className="font-semibold text-gray-800">{teacher.name}</span> ({teacher.email})
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            cleanupCamera();
                            onClose();
                        }}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 cursor-pointer"
                    >
                        <X size={20} />
                    </button>
                </div>

                <div className="p-6 space-y-4 overflow-y-auto">
                    {/* Mode Switcher */}
                    <div className="flex bg-slate-100 p-1 rounded-xl gap-1">
                        <button
                            type="button"
                            onClick={() => handleSwitchMode('webcam')}
                            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                mode === 'webcam' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <Camera className="w-3.5 h-3.5" />
                            Webcam Capture
                        </button>
                        <button
                            type="button"
                            onClick={() => handleSwitchMode('upload')}
                            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                mode === 'upload' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <Upload className="w-3.5 h-3.5" />
                            Upload Photo
                        </button>
                    </div>

                    {/* Status Banner */}
                    <div
                        className={`p-3 rounded-xl flex items-center gap-2.5 text-xs font-medium border ${
                            statusType === 'loading'
                                ? 'bg-blue-50 text-blue-700 border-blue-100'
                                : statusType === 'success'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
                                    : statusType === 'error'
                                        ? 'bg-rose-50 text-rose-700 border-rose-100'
                                        : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                    >
                        {statusType === 'loading' && <Loader2 size={16} className="animate-spin shrink-0" />}
                        {statusType === 'success' && <CheckCircle size={16} className="shrink-0" />}
                        {statusType === 'error' && <AlertTriangle size={16} className="shrink-0" />}
                        <span>{statusMessage}</span>
                    </div>

                    {/* Viewport */}
                    {mode === 'webcam' ? (
                        <div className="space-y-3">
                            <div className="aspect-[4/3] w-full bg-slate-900 rounded-xl overflow-hidden relative flex items-center justify-center">
                                {previewUrl ? (
                                    <img src={previewUrl} alt="Captured face" className="w-full h-full object-cover" />
                                ) : (
                                    <video
                                        ref={videoRef}
                                        autoPlay
                                        muted
                                        playsInline
                                        className="w-full h-full object-cover transform scale-x-[-1]"
                                    />
                                )}
                            </div>
                            <div className="flex justify-center gap-2">
                                {previewUrl ? (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setPreviewUrl(null);
                                            setCapturedBase64(null);
                                            setDescriptor(null);
                                            setStatusType('idle');
                                            setStatusMessage('Position your face in the camera frame and click Capture & Scan.');
                                        }}
                                        className="px-4 py-2 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl cursor-pointer"
                                    >
                                        Retake Photo
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        disabled={!isModelLoaded || isDetecting}
                                        onClick={handleCaptureWebcam}
                                        className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-sm disabled:opacity-50 cursor-pointer"
                                    >
                                        {isDetecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                                        Capture &amp; Scan Face
                                    </button>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="aspect-[4/3] w-full bg-gray-50 rounded-xl border-2 border-dashed border-gray-200 flex flex-col items-center justify-center relative overflow-hidden group">
                            {previewUrl ? (
                                <>
                                    <img
                                        ref={imgRef}
                                        src={previewUrl}
                                        alt="Preview"
                                        onLoad={handleImageLoad}
                                        className={`w-full h-full object-cover ${isDetecting ? 'opacity-50 blur-sm' : ''}`}
                                    />
                                    {isDetecting && (
                                        <div className="absolute inset-0 flex items-center justify-center">
                                            <div className="bg-white/85 px-4 py-2 rounded-full shadow flex items-center gap-2 text-xs font-semibold text-indigo-600">
                                                <Loader2 size={15} className="animate-spin" /> Scanning...
                                            </div>
                                        </div>
                                    )}
                                </>
                            ) : (
                                <div className="text-center p-6">
                                    <div className="w-14 h-14 bg-indigo-50 text-indigo-500 rounded-full flex items-center justify-center mx-auto mb-3">
                                        <Upload size={26} />
                                    </div>
                                    <p className="text-sm text-gray-900 font-medium">Click to upload a photo</p>
                                    <p className="text-gray-500 text-xs mt-1">JPG or PNG. Ensure face is clearly visible.</p>
                                </div>
                            )}

                            <input
                                type="file"
                                accept="image/*"
                                onChange={handleFileChange}
                                disabled={!isModelLoaded || isDetecting}
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
                            />
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex justify-end gap-3">
                    <button
                        type="button"
                        onClick={() => {
                            cleanupCamera();
                            onClose();
                        }}
                        className="px-4 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl cursor-pointer"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={!descriptor || isRegistering || isDetecting}
                        onClick={handleSubmit}
                        className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-sm disabled:opacity-40 cursor-pointer"
                    >
                        {isRegistering && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        {isRegistering ? 'Registering...' : 'Confirm Registration'}
                    </button>
                </div>
            </div>
        </div>
    );
}
