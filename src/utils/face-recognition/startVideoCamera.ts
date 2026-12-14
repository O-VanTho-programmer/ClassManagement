import { RefObject } from 'react';

export const startVideo = (videoRef: RefObject<HTMLVideoElement | null>): Promise<MediaStream | null> => {
    return new Promise((resolve, reject) => {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            reject(new Error("getUserMedia not supported"));
            return;
        }

        const attachStream = (stream: MediaStream) => {
            if (videoRef.current) {
                videoRef.current.srcObject = stream;
                resolve(stream);
            } else {
                stream.getTracks().forEach(track => track.stop());
                reject(new Error("Video element not available"));
            }
        };

        navigator.mediaDevices
            .getUserMedia({
                video: {
                    facingMode: 'user',
                    width: { ideal: 1280, min: 640 },
                    height: { ideal: 720, min: 480 },
                },
            })
            .then(attachStream)
            .catch(() => {
                // Fallback to basic constraints if webcam does not support requested resolution
                navigator.mediaDevices
                    .getUserMedia({ video: true })
                    .then(attachStream)
                    .catch((err) => {
                        console.log("Camera access denied or unavailable.", err);
                        reject(err);
                    });
            });
    });
};
