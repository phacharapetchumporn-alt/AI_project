document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements - Camera & Translation
    const clientWebcam = document.getElementById('client-webcam');
    const flaskStream = document.getElementById('flask-stream');
    const statusText = document.getElementById('status-text');
    const statusDot = document.getElementById('status-dot');
    const predictionWord = document.getElementById('prediction-word');
    const predictionConfidence = document.getElementById('prediction-confidence');
    const sentenceOutput = document.getElementById('sentence-output');
    const transOverlay = document.getElementById('trans-overlay');
    const btnToggleTranslate = document.getElementById('btn-toggle-translate');
    const btnClear = document.getElementById('btn-clear-sentence');
    const btnBackspace = document.getElementById('btn-backspace-sentence');
    const cameraCard = document.getElementById('camera-translator');
    const btnExpandCam = document.getElementById('btn-expand-cam');
    const expandIcon = document.getElementById('expand-icon');
    const expandText = document.getElementById('expand-text');
    const toast = document.getElementById('toast-notification');
    const toastText = document.getElementById('toast-text');
    // Mobile & Camera Controls
    const btnFlipCam = document.getElementById('btn-flip-cam');
    const btnFlipCamBottom = document.getElementById('btn-flip-cam-bottom');
    const btnCameraPower = document.getElementById('btn-camera-power');
    const iconCamPower = document.getElementById('icon-cam-power');
    const btnMobileFullscreen = document.getElementById('btn-mobile-fullscreen');
    const iconMobileFs = document.getElementById('icon-mobile-fs');
    const btnSpeakSentence = document.getElementById('btn-speak-sentence');
    const btnSpeakInline = document.getElementById('btn-speak-inline');
    const cameraFallbackScreen = document.getElementById('camera-fallback-screen');
    const btnStartCamera = document.getElementById('btn-start-camera');
    const fallbackTitle = document.getElementById('fallback-title');
    const fallbackDesc = document.getElementById('fallback-desc');
    const fallbackIconI = document.getElementById('fallback-icon-i');
    const mobileHttpsTip = document.getElementById('mobile-https-tip');
    const linkSwitchHttps = document.getElementById('link-switch-https');
    const scannerHud = document.getElementById('scanner-hud');
    const btnStreamSource = document.getElementById('btn-stream-source');
    const streamSourceIcon = document.getElementById('stream-source-icon');
    const streamSourceText = document.getElementById('stream-source-text');
    const skeletonCanvas = document.getElementById('skeleton-canvas');
    const skeletonCtx = skeletonCanvas && typeof skeletonCanvas.getContext === 'function' ? skeletonCanvas.getContext('2d') : null;
    const btnToggleSkeleton = document.getElementById('btn-toggle-skeleton');
    const skeletonIcon = document.getElementById('skeleton-icon');
    const skeletonBtnText = document.getElementById('skeleton-btn-text');
    // Mobile Connect Modal Elements
    const btnOpenMobileModal = document.getElementById('btn-open-mobile-modal');
    const mobileModalOverlay = document.getElementById('mobile-modal-overlay');
    const btnCloseMobileModal = document.getElementById('btn-close-mobile-modal');
    const qrCodeImage = document.getElementById('qr-code-image');
    const qrLoading = document.getElementById('qr-loading');
    const mobileUrlInput = document.getElementById('mobile-url-input');
    const btnCopyUrl = document.getElementById('btn-copy-url');
    // App state
    let isTranslationActive = true;
    let isBackendConnected = false;
    let isCameraRunning = false;
    let currentFacingMode = 'user'; // 'user' (front) or 'environment' (back)
    let currentStreamMode = 'client'; // 'client' or 'server'
    let isClientFeatureSending = false;
    let nextLandmarkRetryAt = 0;
    let apiInterval = null;
    let localStream = null;
    // Server origin
    const serverUrl = window.location.origin;
    const isLocalFile = window.location.protocol === 'file:';
    // Show a premium toast notification
    function showToast(message) {
        if (!toast || !toastText) return;
        toastText.textContent = message;
        toast.classList.add('show');
        setTimeout(() => {
            toast.classList.remove('show');
        }, 3000);
    }
    // Thai Text-to-Speech (TTS)
    function speakText(text) {
        if (!text || text === '...' || text === 'กำลังรอสัญญาณมือ...') {
            showToast('ยังไม่มีข้อความสำหรับการอ่านออกเสียง');
            return;
        }
        if ('speechSynthesis' in window) {
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.lang = 'th-TH';
            utterance.rate = 0.95;
            utterance.pitch = 1.0;
            window.speechSynthesis.speak(utterance);
            showToast(`ðŸ”Š กำลังอ่านออกเสียง: "${text}"`);
        } else {
            showToast('อุปกรณ์ของคุณไม่รองรับฟังก์ชัน Text-to-Speech');
        }
    }
    // Stop current media stream tracks
    function stopStreamTracks() {
        if (localStream) {
            localStream.getTracks().forEach(track => {
                track.stop();
            });
            localStream = null;
        }
    }
    // Display camera fallback screen with message
    function showCameraFallback(title, desc, iconClass = 'fa-solid fa-video-slash') {
        if (clientWebcam) clientWebcam.style.display = 'none';
        if (flaskStream) flaskStream.style.display = 'none';
        if (scannerHud) scannerHud.style.display = 'none';
        if (cameraFallbackScreen) {
            cameraFallbackScreen.style.display = 'flex';
            if (fallbackTitle) fallbackTitle.textContent = title;
            if (fallbackDesc) fallbackDesc.textContent = desc;
            if (fallbackIconI) fallbackIconI.className = iconClass;
        }
        statusText.textContent = 'CAMERA PAUSED';
        statusDot.className = 'indicator-dot';
        statusDot.style.backgroundColor = '#ef4444';
        statusDot.style.boxShadow = 'none';
        if (btnCameraPower) btnCameraPower.classList.remove('active');
        if (iconCamPower) iconCamPower.className = 'fa-solid fa-video-slash';
    }
    // Initialize camera stream
    async function initCamera() {
        // Detect if mobile browser in insecure context
        const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
        const isSecure = window.isSecureContext;
        const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
        const isHttp = window.location.protocol === 'http:';
        // Show HTTPS tip immediately if on HTTP and not localhost
        if ((isHttp || !isSecure) && !isLocal) {
            if (mobileHttpsTip) {
                mobileHttpsTip.style.display = 'flex';
                if (linkSwitchHttps) {
                    linkSwitchHttps.href = `https://${window.location.hostname}:5000${window.location.pathname}`;
                }
            }
        }
        // On mobile: show fallback screen with open-camera button first
        // (require user gesture for camera permission on mobile browsers)
        if (isMobile) {
            showCameraFallback(
                'แตะเพื่อเปิดกล้อง',
                'กดปุ่มด้านล่างเพื่ออนุญาตให้เว็บไซต์เข้าถึงกล้องโทรศัพท์ของคุณ',
                'fa-solid fa-camera'
            );
            // Show the fallback screen (override the display:none)
            if (cameraFallbackScreen) cameraFallbackScreen.style.display = 'flex';
            return; // Wait for user to tap the button
        }
        // Check backend prediction endpoint
        if (!isLocalFile) {
            try {
                const response = await fetch(`${serverUrl}/api/prediction`, { method: 'GET' });
                if (response.ok) {
                    isBackendConnected = true;
                }
            } catch (err) {
                console.log("Cannot connect to Flask server prediction API:", err);
                isBackendConnected = false;
            }
        }
        // Start client camera stream directly (PC)
        await startClientWebcam('user');
    }
    // Start Client Webcam (Mobile & PC WebRTC)
    async function startClientWebcam(facingMode = currentFacingMode) {
        currentFacingMode = facingMode;
        // Check WebRTC / secure context support
        const isHttp = window.location.protocol === 'http:';
        const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            showCameraFallback(
                'ไม่สามารถเปิดกล้องได้',
                isHttp && !isLocal
                    ? 'เบราว์เซอร์บนมือถือต้องการ HTTPS เพื่อเปิดกล้อง กรุณาเปิดผ่าน HTTPS (แตะลิงก์ด้านล่าง)'
                    : 'เบราว์เซอร์ของคุณไม่รองรับการเปิดกล้องผ่าน WebRTC กรุณาอัปเดตเบราว์เซอร์',
                'fa-solid fa-triangle-exclamation'
            );
            if (cameraFallbackScreen) cameraFallbackScreen.style.display = 'flex';
            if (isHttp && !isLocal && mobileHttpsTip) {
                mobileHttpsTip.style.display = 'flex';
                if (linkSwitchHttps) {
                    linkSwitchHttps.href = `https://${window.location.hostname}:5000${window.location.pathname}`;
                }
            }
            return;
        }
        // Stop prior tracks
        stopStreamTracks();
        // Hide fallback screen
        if (cameraFallbackScreen) cameraFallbackScreen.style.display = 'none';
        if (clientWebcam) clientWebcam.style.display = 'block';
        if (flaskStream) flaskStream.style.display = 'none';
        // Fallback constraint attempts
        const attempts = [
            {
                video: {
                    facingMode: { ideal: facingMode },
                    width: { ideal: 1280 },
                    height: { ideal: 720 }
                },
                audio: false
            },
            {
                video: {
                    facingMode: facingMode
                },
                audio: false
            },
            {
                video: true,
                audio: false
            }
        ];
        let streamObtained = null;
        let lastErr = null;
        for (const constraints of attempts) {
            try {
                streamObtained = await navigator.mediaDevices.getUserMedia(constraints);
                if (streamObtained) break;
            } catch (err) {
                lastErr = err;
            }
        }
        if (streamObtained) {
            localStream = streamObtained;
            isCameraRunning = true;
            clientWebcam.srcObject = localStream;
            // Critical for iOS Safari & Android mobile autoplay
            clientWebcam.setAttribute('playsinline', 'true');
            clientWebcam.setAttribute('webkit-playsinline', 'true');
            clientWebcam.muted = true;
            try {
                await clientWebcam.play();
            } catch (pErr) {
                console.warn('Autoplay prevented:', pErr);
            }
            if (cameraFallbackScreen) cameraFallbackScreen.style.display = 'none';
            if (scannerHud) scannerHud.style.display = 'block';
            const camName = facingMode === 'user' ? 'กล้องหน้า' : 'กล้องหลัง';
            statusText.textContent = isBackendConnected ? `AI CONNECTED (${camName})` : `LIVE (${camName})`;
            statusDot.className = 'indicator-dot active';
            statusDot.style.backgroundColor = '#10b981';
            statusDot.style.boxShadow = '0 0 8px #10b981';
            if (btnCameraPower) btnCameraPower.classList.add('active');
            if (iconCamPower) iconCamPower.className = 'fa-solid fa-video';
            showToast(`เปิด${camName}แล้ว กำลังเตรียมตัวตรวจจับ Skeleton`);
            // Initialize in-browser MediaPipe Holistic if available
            if (!clientHolistic) {
                initClientHolistic();
            }
            if (isHolisticReady && !clientHolisticAnimId) {
                clientHolisticLoop();
            }
            // Always run the idle guide / fallback loop if client holistic is not ready
            if (!isHolisticReady && !idleGuideAnimId) {
                startIdleGuideLoop();
            }
            if (!isBackendConnected) {
                showOfflinePrediction();
            }
        } else {
            console.error("Camera access failed:", lastErr);
            isCameraRunning = false;
            let errMsg = 'ไม่สามารถเปิดกล้องได้';
            let errDesc = 'โปรดตรวจสอบการอนุญาตสิทธิ์กล้องในการตั้งค่าของเบราว์เซอร์';
            if (lastErr) {
                if (lastErr.name === 'NotAllowedError' || lastErr.name === 'PermissionDeniedError') {
                    errMsg = 'สิทธิ์การใช้กล้องถูกปฏิเสธ';
                    errDesc = 'โปรดแตะอนุญาต (Allow) การเข้าถึงกล้องในการตั้งค่าเบราว์เซอร์ แล้วแตะปุ่มด้านล่างเพื่อลองใหม่';
                } else if (lastErr.name === 'NotFoundError' || lastErr.name === 'DevicesNotFoundError') {
                    errMsg = 'ไม่พบอุปกรณ์กล้อง';
                    errDesc = 'อุปกรณ์นี้ไม่มีกล้อง หรือกล้องไม่ได้เชื่อมต่ออยู่';
                } else if (lastErr.name === 'NotReadableError' || lastErr.name === 'TrackStartError') {
                    errMsg = 'กล้องกำลังถูกใช้งานอยู่';
                    errDesc = 'กล้องอาจถูกใช้งานโดยแอปพลิเคชันอื่น โปรดปิดแอปอื่นแล้วลองใหม่อีกครั้ง';
                }
            }
            showCameraFallback(errMsg, errDesc, 'fa-solid fa-video-slash');
        }
    }
    // Stop Client Webcam
    function stopClientWebcam() {
        stopStreamTracks();
        if (clientWebcam) clientWebcam.srcObject = null;
        isCameraRunning = false;
        if (clientHolisticAnimId) {
            cancelAnimationFrame(clientHolisticAnimId);
            clientHolisticAnimId = null;
        }
        if (idleGuideAnimId) {
            cancelAnimationFrame(idleGuideAnimId);
            idleGuideAnimId = null;
        }
        lastLandmarksData = null;
        if (skeletonCtx && skeletonCanvas) {
            skeletonCtx.clearRect(0, 0, skeletonCanvas.width, skeletonCanvas.height);
        }
        if (apiInterval) clearInterval(apiInterval);
        showCameraFallback('กล้องถูกปิดอยู่', 'แตะปุ่มด้านล่างหรือไอคอนกล้องเพื่อเปิดการทำงานใหม่');
        showToast('ปิดการทำงานของกล้องแล้ว');
    }
    // Toggle Camera On/Off
    function toggleCameraPower() {
        if (isCameraRunning) {
            stopClientWebcam();
        } else {
            if (currentStreamMode === 'server') {
                switchStreamMode('server');
            } else {
                startClientWebcam(currentFacingMode);
            }
        }
    }
    // Flip Camera Front/Rear (for Mobile Phone)
    function flipCamera() {
        currentFacingMode = currentFacingMode === 'user' ? 'environment' : 'user';
        if (btnFlipCam) btnFlipCam.classList.add('rotating');
        if (btnFlipCamBottom) btnFlipCamBottom.classList.add('rotating');
        setTimeout(() => {
            if (btnFlipCam) btnFlipCam.classList.remove('rotating');
            if (btnFlipCamBottom) btnFlipCamBottom.classList.remove('rotating');
        }, 600);
        showToast(`กำลังสลับไปยัง${currentFacingMode === 'user' ? 'กล้องหน้า' : 'กล้องหลัง'}...`);
        startClientWebcam(currentFacingMode);
    }
    // -------------------------------------------------------------------------
    // AI Frame Capture & Skeleton Landmark Rendering (MediaPipe TSL 150)
    // -------------------------------------------------------------------------
    let isSkeletonEnabled = true;
    let clientHolistic = null;
    let isHolisticReady = false;
    let isProcessingHolistic = false;
    let clientHolisticAnimId = null;
    let lastLandmarksData = null;
    let lastLandmarksTime = 0;
    let idleGuideAnimId = null;
    // Hand connections (including palm metacarpal arches)
    const HAND_CONNECTIONS = [
        [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
        [0, 5], [5, 6], [6, 7], [7, 8],       // Index
        [0, 9], [9, 10], [10, 11], [11, 12],  // Middle
        [0, 13], [13, 14], [14, 15], [15, 16],// Ring
        [0, 17], [17, 18], [18, 19], [19, 20],// Pinky
        [5, 9], [9, 13], [13, 17]             // Palm base arch
    ];
    // Upper body Pose connections
    const POSE_CONNECTIONS = [
        [11, 12], // Shoulders
        [11, 13], [13, 15], // Left arm (shoulder -> elbow -> wrist)
        [12, 14], [14, 16], // Right arm (shoulder -> elbow -> wrist)
        [11, 23], [12, 24], // Torso sides
        [23, 24], // Waist / hips
        // Face outline
        [0, 1], [1, 2], [2, 3], [3, 7], // Left eye & ear
        [0, 4], [4, 5], [5, 6], [6, 8], // Right eye & ear
        [9, 10] // Mouth
    ];
    // Extract standardized landmarks from either client Holistic or backend API
    function extractNormalizedLandmarks(input) {
        if (!input) return null;
        const pose = input.poseLandmarks || input.pose || [];
        const leftHand = input.leftHandLandmarks || input.leftHand || [];
        const rightHand = input.rightHandLandmarks || input.rightHand || [];
        return { pose, leftHand, rightHand };
    }
    // Toggle Skeleton Overlay on/off
    function toggleSkeleton(forcedState) {
        if (typeof forcedState === 'boolean') {
            isSkeletonEnabled = forcedState;
        } else {
            isSkeletonEnabled = !isSkeletonEnabled;
        }
        if (btnToggleSkeleton) {
            if (isSkeletonEnabled) {
                btnToggleSkeleton.classList.add('active');
            } else {
                btnToggleSkeleton.classList.remove('active');
            }
        }
        if (skeletonCanvas) {
            if (isSkeletonEnabled && currentStreamMode === 'client') {
                skeletonCanvas.style.display = 'block';
                skeletonCanvas.classList.remove('hidden');
            } else {
                skeletonCanvas.classList.add('hidden');
                if (skeletonCtx) {
                    skeletonCtx.clearRect(0, 0, skeletonCanvas.width, skeletonCanvas.height);
                }
            }
        }
        showToast(isSkeletonEnabled ? 'เปิดการแสดงโครงกระดูก AI (Skeleton Overlay)' : 'ปิดการแสดงโครงกระดูก AI แล้ว');
    }
    // Initialize in-browser MediaPipe Holistic tracker
    function initClientHolistic() {
        if (typeof window.Holistic === 'function') {
            try {
                clientHolistic = new window.Holistic({
                    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/holistic/${file}`
                });
                clientHolistic.setOptions({
                    modelComplexity: 1,
                    smoothLandmarks: true,
                    enableSegmentation: false,
                    smoothSegmentation: false,
                    refineFaceLandmarks: false,
                    minDetectionConfidence: 0.5,
                    minTrackingConfidence: 0.5
                });
                clientHolistic.onResults((results) => {
                    if (!isCameraRunning || currentStreamMode !== 'client') return;
                    lastLandmarksTime = Date.now();
                    if (isSkeletonEnabled) drawSkeleton(results);
                    if (isTranslationActive) {
                        sendClientLandmarks(results);
                    }
                });
                isHolisticReady = true;
                console.log('[MediaPipe] Client Holistic tracker initialized successfully.');
            } catch (err) {
                console.warn('[MediaPipe] Client Holistic initialization error:', err);
                isHolisticReady = false;
                clientHolistic = null;
                setSkeletonStatus('โหลดตัวตรวจจับ Skeleton ไม่สำเร็จ กรุณาตรวจอินเทอร์เน็ตแล้วเปิดกล้องใหม่', true);
            }
        } else {
            setSkeletonStatus('ไม่พบตัวตรวจจับ Skeleton กรุณาตรวจอินเทอร์เน็ตแล้วรีเฟรชหน้าเว็บ', true);
        }
    }
    // Continuous RAF frame processing for client-side Holistic
    async function clientHolisticLoop() {
        if (!isCameraRunning || currentStreamMode !== 'client') {
            clientHolisticAnimId = requestAnimationFrame(clientHolisticLoop);
            return;
        }
        if (isHolisticReady && clientHolistic && !isProcessingHolistic && clientWebcam && !clientWebcam.paused && clientWebcam.readyState >= 2) {
            isProcessingHolistic = true;
            try {
                await clientHolistic.send({ image: clientWebcam });
            } catch (e) {
                console.error('[Skeleton] Landmark detection failed:', e);
                isHolisticReady = false;
                clientHolistic = null;
                clientHolisticAnimId = null;
                setSkeletonStatus('ตรวจจับ Skeleton ไม่สำเร็จ กรุณาตรวจอินเทอร์เน็ตแล้วเปิดกล้องใหม่', true);
                return;
            } finally {
                isProcessingHolistic = false;
            }
        }
        clientHolisticAnimId = requestAnimationFrame(clientHolisticLoop);
    }
    // Start background guide animation loop when waiting for hands / offline
    function startIdleGuideLoop() {
        if (idleGuideAnimId) cancelAnimationFrame(idleGuideAnimId);
        function renderLoop() {
            if (!isCameraRunning || currentStreamMode !== 'client') {
                idleGuideAnimId = null;
                return;
            }
            if (isSkeletonEnabled && (!lastLandmarksData || Date.now() - lastLandmarksTime > 1200)) {
                drawSkeleton(null);
            }
            idleGuideAnimId = requestAnimationFrame(renderLoop);
        }
        idleGuideAnimId = requestAnimationFrame(renderLoop);
    }
    // Draw HUD Cyber Guide when camera is active but hands are not yet detected
    function drawIdleSkeletonGuide(ctx, w, h) {
        const time = Date.now() * 0.003;
        const pulse = 0.55 + 0.35 * Math.sin(time);
        ctx.save();
        ctx.strokeStyle = `rgba(99, 102, 241, ${0.45 * pulse})`;
        ctx.lineWidth = 2.0;
        ctx.setLineDash([6, 6]);
        ctx.shadowColor = '#6366f1';
        ctx.shadowBlur = 8;
        const centerX = w * 0.5;
        const topY = h * 0.22;
        const shoulderW = w * 0.28;
        const hipW = w * 0.20;
        const hipY = h * 0.65;
        // Head outline guide
        ctx.beginPath();
        ctx.arc(centerX, topY - h * 0.08, Math.min(w, h) * 0.075, 0, Math.PI * 2);
        ctx.stroke();
        // Shoulders & Torso outline
        ctx.beginPath();
        ctx.moveTo(centerX - shoulderW, topY);
        ctx.lineTo(centerX + shoulderW, topY);
        ctx.lineTo(centerX + hipW, hipY);
        ctx.lineTo(centerX - hipW, hipY);
        ctx.closePath();
        ctx.stroke();
        // Left Hand Placement Target Box
        const leftBoxX = centerX - shoulderW * 0.95;
        const handBoxY = h * 0.46;
        const boxSize = Math.min(w, h) * 0.17;
        ctx.strokeStyle = `rgba(6, 182, 212, ${0.55 * pulse})`;
        ctx.shadowColor = '#06b6d4';
        ctx.strokeRect(leftBoxX - boxSize * 0.5, handBoxY - boxSize * 0.5, boxSize, boxSize);
        // Right Hand Placement Target Box
        const rightBoxX = centerX + shoulderW * 0.95;
        ctx.strokeStyle = `rgba(16, 185, 129, ${0.55 * pulse})`;
        ctx.shadowColor = '#10b981';
        ctx.strokeRect(rightBoxX - boxSize * 0.5, handBoxY - boxSize * 0.5, boxSize, boxSize);
        // Helper label
        ctx.setLineDash([]);
        ctx.font = '600 12px "Prompt", sans-serif';
        ctx.fillStyle = `rgba(226, 232, 240, ${0.85 * pulse})`;
        ctx.textAlign = 'center';
        ctx.shadowBlur = 6;
        ctx.shadowColor = '#6366f1';
        ctx.fillText('⚡ ยกมือขึ้นในกล้องเพื่อเริ่มตรวจจับโครงกระดูก AI', centerX, hipY + 32);
        ctx.restore();
    }
    // Main Draw Skeleton function
    function drawSkeleton(landmarksInput) {
        if (!skeletonCanvas || !skeletonCtx || !clientWebcam || !isSkeletonEnabled) return;
        if (currentStreamMode !== 'client') return;
        // Container visible bounds
        const container = clientWebcam.parentElement;
        const w = (container ? container.clientWidth : 0) || clientWebcam.clientWidth || 640;
        const h = (container ? container.clientHeight : 0) || clientWebcam.clientHeight || 480;
        if (skeletonCanvas.width !== w || skeletonCanvas.height !== h) {
            skeletonCanvas.width = w;
            skeletonCanvas.height = h;
        }
        skeletonCtx.clearRect(0, 0, w, h);
        const data = extractNormalizedLandmarks(landmarksInput);
        const hasPose = data && data.pose && data.pose.length > 0;
        const hasLeftHand = data && data.leftHand && data.leftHand.length > 0;
        const hasRightHand = data && data.rightHand && data.rightHand.length > 0;
        // If no landmarks detected, draw high-tech cyber guidance skeleton
        if (!hasPose && !hasLeftHand && !hasRightHand) {
            drawIdleSkeletonGuide(skeletonCtx, w, h);
            return;
        }
        // Cache last detected landmarks
        lastLandmarksData = data;
        lastLandmarksTime = Date.now();
        // Exact object-fit: cover coordinate transformer
        const vW = clientWebcam.videoWidth || 640;
        const vH = clientWebcam.videoHeight || 480;
        const videoAspect = vW / vH;
        const screenAspect = w / h;
        let scale = 1, offX = 0, offY = 0;
        if (screenAspect > videoAspect) {
            scale = w / vW;
            offY = (h - vH * scale) / 2;
        } else {
            scale = h / vH;
            offX = (w - vW * scale) / 2;
        }
        function mapCoord(normX, normY) {
            return {
                x: normX * vW * scale + offX,
                y: normY * vH * scale + offY
            };
        }
        // -------------------------------------------------------------
        // 1. Draw Upper Body Pose Skeleton
        // -------------------------------------------------------------
        let leftWristCoord = null;
        let rightWristCoord = null;
        if (hasPose) {
            const pose = data.pose;
            // Draw Neck line (Mid-shoulders to Nose)
            const p11 = pose[11], p12 = pose[12], p0 = pose[0];
            if (p11 && p12 && p0) {
                const midX = (p11.x + p12.x) * 0.5;
                const midY = (p11.y + p12.y) * 0.5;
                const cMid = mapCoord(midX, midY);
                const cNose = mapCoord(p0.x, p0.y);
                skeletonCtx.beginPath();
                skeletonCtx.strokeStyle = '#818cf8';
                skeletonCtx.lineWidth = 2.6;
                skeletonCtx.shadowColor = '#6366f1';
                skeletonCtx.shadowBlur = 8;
                skeletonCtx.moveTo(cMid.x, cMid.y);
                skeletonCtx.lineTo(cNose.x, cNose.y);
                skeletonCtx.stroke();
            }
            // Draw Major Pose Connections
            skeletonCtx.beginPath();
            skeletonCtx.strokeStyle = '#818cf8';
            skeletonCtx.lineWidth = 2.6;
            skeletonCtx.shadowColor = '#6366f1';
            skeletonCtx.shadowBlur = 8;
            for (const [startIdx, endIdx] of POSE_CONNECTIONS) {
                const pt1 = pose[startIdx];
                const pt2 = pose[endIdx];
                if (pt1 && pt2 && (pt1.v === undefined || pt1.v > 0.2) && (pt2.v === undefined || pt2.v > 0.2)) {
                    const c1 = mapCoord(pt1.x, pt1.y);
                    const c2 = mapCoord(pt2.x, pt2.y);
                    skeletonCtx.moveTo(c1.x, c1.y);
                    skeletonCtx.lineTo(c2.x, c2.y);
                }
            }
            skeletonCtx.stroke();
            // Pose Joint Nodes (Shoulders, Elbows, Wrists, Hips)
            const majorJoints = [11, 12, 13, 14, 15, 16, 23, 24];
            for (const idx of majorJoints) {
                const pt = pose[idx];
                if (pt && (pt.v === undefined || pt.v > 0.2)) {
                    const c = mapCoord(pt.x, pt.y);
                    // Remember wrists to connect to hands
                    if (idx === 15) leftWristCoord = c;
                    if (idx === 16) rightWristCoord = c;
                    // Outer joint glow circle
                    skeletonCtx.beginPath();
                    skeletonCtx.arc(c.x, c.y, 5, 0, 2 * Math.PI);
                    skeletonCtx.fillStyle = '#a855f7';
                    skeletonCtx.shadowColor = '#c084fc';
                    skeletonCtx.shadowBlur = 10;
                    skeletonCtx.fill();
                    // Inner bright core
                    skeletonCtx.beginPath();
                    skeletonCtx.arc(c.x, c.y, 2.2, 0, 2 * Math.PI);
                    skeletonCtx.fillStyle = '#ffffff';
                    skeletonCtx.shadowBlur = 0;
                    skeletonCtx.fill();
                }
            }
            // Facial Nodes (Nose, Eyes, Ears)
            const facePoints = [0, 1, 2, 4, 5, 7, 8];
            for (const idx of facePoints) {
                const pt = pose[idx];
                if (pt && (pt.v === undefined || pt.v > 0.3)) {
                    const c = mapCoord(pt.x, pt.y);
                    skeletonCtx.beginPath();
                    skeletonCtx.arc(c.x, c.y, 2.8, 0, 2 * Math.PI);
                    skeletonCtx.fillStyle = '#c084fc';
                    skeletonCtx.shadowColor = '#6366f1';
                    skeletonCtx.shadowBlur = 6;
                    skeletonCtx.fill();
                }
            }
        }
        // -------------------------------------------------------------
        // 2. Draw Hand Skeleton (21 Landmarks with Neon Cyber Aesthetics)
        // -------------------------------------------------------------
        function drawHand(points, lineColor, glowColor, dotColor, badgeText, wristBridgeCoord) {
            if (!points || points.length === 0) return;
            // Connect Pose Wrist to Hand Root (Bionic Arm Link)
            const rootCoord = mapCoord(points[0].x, points[0].y);
            if (wristBridgeCoord) {
                skeletonCtx.beginPath();
                skeletonCtx.strokeStyle = lineColor;
                skeletonCtx.lineWidth = 2.4;
                skeletonCtx.setLineDash([4, 4]);
                skeletonCtx.shadowColor = glowColor;
                skeletonCtx.shadowBlur = 8;
                skeletonCtx.moveTo(wristBridgeCoord.x, wristBridgeCoord.y);
                skeletonCtx.lineTo(rootCoord.x, rootCoord.y);
                skeletonCtx.stroke();
                skeletonCtx.setLineDash([]);
            }
            // Draw Hand Finger & Palm Connections
            skeletonCtx.beginPath();
            skeletonCtx.strokeStyle = lineColor;
            skeletonCtx.lineWidth = 2.4;
            skeletonCtx.shadowColor = glowColor;
            skeletonCtx.shadowBlur = 9;
            for (const [s, e] of HAND_CONNECTIONS) {
                const p1 = points[s];
                const p2 = points[e];
                if (p1 && p2) {
                    const c1 = mapCoord(p1.x, p1.y);
                    const c2 = mapCoord(p2.x, p2.y);
                    skeletonCtx.moveTo(c1.x, c1.y);
                    skeletonCtx.lineTo(c2.x, c2.y);
                }
            }
            skeletonCtx.stroke();
            // Draw Hand Joints & Fingertips
            const fingertips = [4, 8, 12, 16, 20];
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (let idx = 0; idx < points.length; idx++) {
                const p = points[idx];
                if (!p) continue;
                const c = mapCoord(p.x, p.y);
                minX = Math.min(minX, c.x);
                minY = Math.min(minY, c.y);
                maxX = Math.max(maxX, c.x);
                maxY = Math.max(maxY, c.y);
                const isFingertip = fingertips.includes(idx);
                if (isFingertip) {
                    // Pulsing outer fingertip ring
                    skeletonCtx.beginPath();
                    skeletonCtx.arc(c.x, c.y, 5.5, 0, 2 * Math.PI);
                    skeletonCtx.strokeStyle = lineColor;
                    skeletonCtx.lineWidth = 1.6;
                    skeletonCtx.shadowColor = glowColor;
                    skeletonCtx.shadowBlur = 10;
                    skeletonCtx.stroke();
                    // Bright inner core
                    skeletonCtx.beginPath();
                    skeletonCtx.arc(c.x, c.y, 3, 0, 2 * Math.PI);
                    skeletonCtx.fillStyle = '#ffffff';
                    skeletonCtx.fill();
                } else {
                    // Inner knuckle joints
                    skeletonCtx.beginPath();
                    skeletonCtx.arc(c.x, c.y, idx === 0 ? 4.5 : 3, 0, 2 * Math.PI);
                    skeletonCtx.fillStyle = dotColor;
                    skeletonCtx.shadowColor = glowColor;
                    skeletonCtx.shadowBlur = 6;
                    skeletonCtx.fill();
                }
            }
            // Draw Subtle Futuristic Hand Corner Brackets & Badge
            if (minX < maxX && minY < maxY) {
                const pad = 12;
                const bx1 = minX - pad, by1 = minY - pad;
                const bx2 = maxX + pad, by2 = maxY + pad;
                const cornerLen = 10;
                skeletonCtx.strokeStyle = lineColor;
                skeletonCtx.lineWidth = 1.5;
                skeletonCtx.shadowColor = glowColor;
                skeletonCtx.shadowBlur = 6;
                // Top-Left corner
                skeletonCtx.beginPath();
                skeletonCtx.moveTo(bx1, by1 + cornerLen);
                skeletonCtx.lineTo(bx1, by1);
                skeletonCtx.lineTo(bx1 + cornerLen, by1);
                skeletonCtx.stroke();
                // Top-Right corner
                skeletonCtx.beginPath();
                skeletonCtx.moveTo(bx2 - cornerLen, by1);
                skeletonCtx.lineTo(bx2, by1);
                skeletonCtx.lineTo(bx2, by1 + cornerLen);
                skeletonCtx.stroke();
                // Bottom-Left corner
                skeletonCtx.beginPath();
                skeletonCtx.moveTo(bx1, by2 - cornerLen);
                skeletonCtx.lineTo(bx1, by2);
                skeletonCtx.lineTo(bx1 + cornerLen, by2);
                skeletonCtx.stroke();
                // Bottom-Right corner
                skeletonCtx.beginPath();
                skeletonCtx.moveTo(bx2 - cornerLen, by2);
                skeletonCtx.lineTo(bx2, by2);
                skeletonCtx.lineTo(bx2, by2 - cornerLen);
                skeletonCtx.stroke();
                // Badge Tag
                skeletonCtx.font = '700 10px monospace';
                skeletonCtx.fillStyle = lineColor;
                skeletonCtx.fillText(badgeText, bx1, by1 - 4);
            }
        }
        // Left Hand: Electric Neon Cyan (#00f0ff)
        if (hasLeftHand) {
            drawHand(data.leftHand, '#00f0ff', '#06b6d4', '#67e8f9', 'L-HAND [AI]', leftWristCoord);
        }
        // Right Hand: Vibrant Neon Emerald (#00ff88)
        if (hasRightHand) {
            drawHand(data.rightHand, '#00ff88', '#10b981', '#34d399', 'R-HAND [AI]', rightWristCoord);
        }
    }
    function setSkeletonStatus(message, failed = false) {
        if (statusText) statusText.textContent = message;
        if (statusDot) {
            statusDot.style.backgroundColor = failed ? '#ef4444' : '#10b981';
            statusDot.style.boxShadow = failed ? 'none' : '0 0 8px #10b981';
        }
    }
    function flattenHandLandmarks(hand) {
        const values = [];
        for (let index = 0; index < 21; index += 1) {
            const point = hand && hand[index] ? hand[index] : null;
            values.push(point ? Number(point.x) || 0 : 0);
            values.push(point ? Number(point.y) || 0 : 0);
            values.push(point ? Number(point.z) || 0 : 0);
        }
        return values;
    }
    async function sendClientLandmarks(results) {
        if (isClientFeatureSending || !results || Date.now() < nextLandmarkRetryAt) return;
        const leftHand = results.leftHandLandmarks || [];
        const rightHand = results.rightHandLandmarks || [];
        const features = flattenHandLandmarks(leftHand).concat(flattenHandLandmarks(rightHand));
        isClientFeatureSending = true;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        try {
            const response = await fetch(`${serverUrl}/api/predict_landmarks`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ features }),
                signal: controller.signal
            });
            const data = await response.json();
            if (!response.ok || !data.success) throw new Error(data.message || 'ระบบแปลจาก Skeleton ไม่พร้อม');
            isBackendConnected = true;
            nextLandmarkRetryAt = 0;
            updateUI(data.prediction, data.confidence, data.sentence);
            const handCount = Number(leftHand.length === 21) + Number(rightHand.length === 21);
            setSkeletonStatus(handCount
                ? `Skeleton: ${handCount} มือ | ${data.frames_collected}/${data.sequence_length} เฟรม`
                : 'Skeleton: ยังไม่พบมือ กรุณายกมือให้เห็นครบทั้งนิ้ว');
        } catch (error) {
            isBackendConnected = false;
            nextLandmarkRetryAt = Date.now() + 1500;
            setSkeletonStatus(`Skeleton: ${error.message || 'เชื่อมต่อ AI ไม่สำเร็จ'} (กำลังลองใหม่)`, true);
            updateUI('เชื่อมต่อ AI ไม่สำเร็จ', '0.0%', sentenceOutput.textContent);
        } finally {
            clearTimeout(timeoutId);
            isClientFeatureSending = false;
        }
    }
    // Switch between Browser Webcam (Client) and OpenCV Server Stream (/video_feed)
    function switchStreamMode(mode) {
        currentStreamMode = mode;
        if (mode === 'server') {
            stopStreamTracks();
            isCameraRunning = true;
            if (clientWebcam) clientWebcam.style.display = 'none';
            if (skeletonCanvas) skeletonCanvas.style.display = 'none';
            if (flaskStream) {
                flaskStream.src = `${serverUrl}/video_feed?t=${Date.now()}`;
                flaskStream.style.display = 'block';
            }
            if (cameraFallbackScreen) cameraFallbackScreen.style.display = 'none';
            if (scannerHud) scannerHud.style.display = 'block';
            if (btnCameraPower) btnCameraPower.classList.add('active');
            if (iconCamPower) iconCamPower.className = 'fa-solid fa-video';
            if (streamSourceText) streamSourceText.textContent = 'กล้อง OpenCV';
            if (streamSourceIcon) streamSourceIcon.className = 'fa-solid fa-server';
            statusText.textContent = 'SERVER STREAM (OpenCV)';
            statusDot.className = 'indicator-dot active';
            statusDot.style.backgroundColor = '#6366f1';
            statusDot.style.boxShadow = '0 0 8px #6366f1';
            if (apiInterval) clearInterval(apiInterval);
            apiInterval = setInterval(pollBackendPrediction, 250);
            showToast('สลับไปยังกล้องเซิร์ฟเวอร์ OpenCV Direct เรียบร้อย');
        } else {
            if (flaskStream) {
                flaskStream.src = '';
                flaskStream.style.display = 'none';
            }
            if (clientWebcam) clientWebcam.style.display = 'block';
            if (skeletonCanvas && isSkeletonEnabled) skeletonCanvas.style.display = 'block';
            if (streamSourceText) streamSourceText.textContent = 'กล้องเว็บ';
            if (streamSourceIcon) streamSourceIcon.className = 'fa-solid fa-desktop';
            if (apiInterval) clearInterval(apiInterval);
            startClientWebcam(currentFacingMode);
            showToast('สลับไปยังกล้องเบราว์เซอร์ เรียบร้อย');
        }
    }
    // Poll predictions from Flask backend
    async function pollBackendPrediction() {
        if (!isTranslationActive) return;
        try {
            const response = await fetch(`${serverUrl}/api/prediction`);
            if (response.ok) {
                const data = await response.json();
                updateUI(data.prediction, data.confidence, data.sentence);
            }
        } catch (err) {
            console.error("Error polling prediction:", err);
        }
    }
    // Never fabricate translations when the AI backend is unavailable.
    function showOfflinePrediction() {
        if (isCameraRunning) {
            updateUI('AI ยังไม่พร้อมใช้งาน', '0.0%', sentenceOutput.textContent);
        }
    }
    // Update UI Elements with smooth animation feedback
    let prevWord = "";
    function updateUI(word, confidence, sentence) {
        if (word !== prevWord && word !== "รอกลุ่มท่าทาง..." && word !== "กำลังรอสัญญาณมือ..." && word !== "Blank" && word !== "พร้อมตรวจจับ") {
            predictionWord.style.transform = 'scale(1.08)';
            predictionWord.style.transition = 'transform 0.15s ease-out';
            setTimeout(() => {
                predictionWord.style.transform = 'scale(1)';
            }, 150);
            transOverlay.style.borderColor = 'rgba(99, 102, 241, 0.4)';
            setTimeout(() => {
                transOverlay.style.borderColor = 'rgba(255, 255, 255, 0.08)';
            }, 300);
        }
        prevWord = word;
        predictionWord.textContent = word;
        predictionConfidence.textContent = confidence;
        sentenceOutput.textContent = sentence || '...';
    }
    async function handleControlAction(action) {
        try {
            const response = await fetch(`${serverUrl}/api/control`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || 'ไม่สามารถสั่งงานระบบแปลได้');
            isBackendConnected = true;
            updateUI(data.prediction, data.confidence, data.sentence);
        } catch (err) {
            showToast('เชื่อมต่อ AI ไม่สำเร็จ ยังไม่ได้แก้ไขประโยค');
        }
    }
    // Camera Event Listeners
    if (btnClear) btnClear.addEventListener('click', () => handleControlAction('clear'));
    if (btnBackspace) btnBackspace.addEventListener('click', () => handleControlAction('backspace'));
    if (btnFlipCam) btnFlipCam.addEventListener('click', flipCamera);
    if (btnFlipCamBottom) btnFlipCamBottom.addEventListener('click', flipCamera);
    if (btnCameraPower) btnCameraPower.addEventListener('click', toggleCameraPower);
    if (btnToggleSkeleton) {
        btnToggleSkeleton.addEventListener('click', () => toggleSkeleton());
    }
    if (btnStreamSource) {
        btnStreamSource.addEventListener('click', () => {
            const nextMode = currentStreamMode === 'client' ? 'server' : 'client';
            switchStreamMode(nextMode);
        });
    }
    if (btnStartCamera) btnStartCamera.addEventListener('click', async () => {
        // On first camera open: also check backend connection
        if (!isBackendConnected && !isLocalFile) {
            try {
                const response = await fetch(`${serverUrl}/api/prediction`, { method: 'GET' });
                if (response.ok) isBackendConnected = true;
            } catch (err) {
                isBackendConnected = false;
            }
        }
        startClientWebcam(currentFacingMode);
    });
    // Speak Button Listeners
    if (btnSpeakSentence) {
        btnSpeakSentence.addEventListener('click', () => {
            const textToSpeak = sentenceOutput.textContent !== '...' ? sentenceOutput.textContent : predictionWord.textContent;
            speakText(textToSpeak);
        });
    }
    if (btnSpeakInline) {
        btnSpeakInline.addEventListener('click', () => {
            const textToSpeak = sentenceOutput.textContent !== '...' ? sentenceOutput.textContent : predictionWord.textContent;
            speakText(textToSpeak);
        });
    }
    // Toggle Translate Visibility
    if (btnToggleTranslate) {
        btnToggleTranslate.addEventListener('click', () => {
            isTranslationActive = !isTranslationActive;
            if (isTranslationActive) {
                transOverlay.classList.remove('hidden');
                btnToggleTranslate.style.backgroundColor = '#ffffff';
                btnToggleTranslate.style.boxShadow = '0 10px 20px rgba(255, 255, 255, 0.15)';
                btnToggleTranslate.querySelector('i').style.color = '#0a0b10';
                showToast('เปิดระบบตรวจจับภาษามือ');
            } else {
                transOverlay.classList.add('hidden');
                btnToggleTranslate.style.backgroundColor = '#ef4444';
                btnToggleTranslate.style.boxShadow = '0 10px 20px rgba(239, 68, 68, 0.3)';
                btnToggleTranslate.querySelector('i').style.color = '#ffffff';
                showToast('ปิดระบบตรวจจับภาษามือชั่วคราว');
            }
        });
    }
    // Mobile Fullscreen Button
    if (btnMobileFullscreen) {
        btnMobileFullscreen.addEventListener('click', () => toggleTheaterMode());
    }
    // ==========================================================================
    // MOBILE QR CODE & CONNECT MODAL
    // ==========================================================================
    async function openMobileModal() {
        if (!mobileModalOverlay) return;
        mobileModalOverlay.classList.add('open');
        mobileModalOverlay.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
        // Fetch server LAN IP information
        let mobileUrl = window.location.origin.replace('http://', 'https://').replace(':5000', '') + ':5000' + window.location.pathname;
        try {
            if (!isLocalFile) {
                const res = await fetch(`${serverUrl}/api/server-info`);
                if (res.ok) {
                    const info = await res.json();
                    // Always use HTTPS URL so mobile camera works
                    mobileUrl = info.https_url + (window.location.pathname !== '/' ? window.location.pathname : '') || mobileUrl;
                }
            }
        } catch (e) {
            console.log("Using current origin for mobile URL:", e);
        }
        if (mobileUrlInput) mobileUrlInput.value = mobileUrl;
        // Generate QR code using API with fallback
        if (qrCodeImage && qrLoading) {
            qrLoading.style.display = 'flex';
            qrCodeImage.style.display = 'none';
            const qrApiUrl = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=8&data=${encodeURIComponent(mobileUrl)}`;
            qrCodeImage.src = qrApiUrl;
            qrCodeImage.onload = () => {
                qrLoading.style.display = 'none';
                qrCodeImage.style.display = 'block';
            };
            qrCodeImage.onerror = () => {
                qrLoading.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> ไม่สามารถโหลดรูป QR Code ได้ (พิมพ์ลิงก์ด้านล่างลงในมือถือ)';
            };
        }
    }
    function closeMobileModal() {
        if (!mobileModalOverlay) return;
        mobileModalOverlay.classList.remove('open');
        mobileModalOverlay.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
    }
    if (btnOpenMobileModal) btnOpenMobileModal.addEventListener('click', openMobileModal);
    if (btnCloseMobileModal) btnCloseMobileModal.addEventListener('click', closeMobileModal);
    if (mobileModalOverlay) {
        mobileModalOverlay.addEventListener('click', (e) => {
            if (e.target === mobileModalOverlay) closeMobileModal();
        });
    }
    if (btnCopyUrl && mobileUrlInput) {
        btnCopyUrl.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(mobileUrlInput.value);
                showToast('คัดลอกลิงก์สำหรับมือถือเรียบร้อยแล้ว');
            } catch (err) {
                mobileUrlInput.select();
                document.execCommand('copy');
                showToast('คัดลอกลิงก์เรียบร้อย');
            }
        });
    }
    // ==========================================================================
    // AUTHENTICATION & USER MANAGEMENT MODULE
    // ==========================================================================
    // Auth DOM Elements
    const authModalOverlay = document.getElementById('auth-modal-overlay');
    const btnCloseAuthModal = document.getElementById('btn-close-auth-modal');
    const tabLogin = document.getElementById('tab-login');
    const tabRegister = document.getElementById('tab-register');
    const formLogin = document.getElementById('form-login');
    const formRegister = document.getElementById('form-register');
    const authModalTitle = document.getElementById('auth-modal-title');
    const authModalSubtitle = document.getElementById('auth-modal-subtitle');
    const authAlert = document.getElementById('auth-alert');
    const authAlertText = document.getElementById('auth-alert-text');
    const authAlertIcon = document.getElementById('auth-alert-icon');
    const btnToggleLoginPwd = document.getElementById('btn-toggle-login-pwd');
    const btnToggleRegPwd = document.getElementById('btn-toggle-reg-pwd');
    const loginPwdInput = document.getElementById('login-password');
    const regPwdInput = document.getElementById('reg-password');
    const authButtonsGroup = document.getElementById('auth-buttons-group');
    const userProfileWidget = document.getElementById('user-profile-widget');
    const userPill = document.getElementById('user-pill');
    const userDisplayName = document.getElementById('user-display-name');
    const dropdownUsername = document.getElementById('dropdown-username');
    const dropdownEmail = document.getElementById('dropdown-email');
    const btnLogout = document.getElementById('btn-logout');
    const btnGive = document.getElementById('btn-give'); // เข้าสู่ระบบ button
    const btnPlan = document.getElementById('btn-plan'); // สมัครสมาชิก button
    const btnSocialGoogle = document.getElementById('btn-social-google');
    const btnSocialGithub = document.getElementById('btn-social-github');
    // Supabase Client Integration
    const SUPABASE_URL = 'https://yotvhpskwnmhupvaxenf.supabase.co';
    const SUPABASE_ANON_KEY = 'sb_publishable_z8cNBJEv-QhG8ULD8yg63A_RdZeaXGa';
    let supabaseClient = null;
    if (window.supabase && typeof window.supabase.createClient === 'function') {
        try {
            supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        } catch (e) {
            console.warn("Supabase initialization error:", e);
        }
    }
    // Show Alert inside Auth Modal
    function showAuthAlert(message, type = 'error') {
        if (!authAlert) return;
        authAlert.className = `auth-alert ${type}`;
        authAlertText.textContent = message;
        if (type === 'error') {
            authAlertIcon.className = 'fa-solid fa-circle-exclamation';
        } else {
            authAlertIcon.className = 'fa-solid fa-circle-check';
        }
        authAlert.style.display = 'flex';
    }
    function hideAuthAlert() {
        if (authAlert) authAlert.style.display = 'none';
    }
    // Switch between Login and Register tabs
    function switchAuthTab(tab) {
        hideAuthAlert();
        if (tab === 'login') {
            tabLogin.classList.add('active');
            tabLogin.setAttribute('aria-selected', 'true');
            tabRegister.classList.remove('active');
            tabRegister.setAttribute('aria-selected', 'false');
            formLogin.style.display = 'flex';
            formRegister.style.display = 'none';
            authModalTitle.textContent = 'เข้าสู่ระบบ SignSubs';
            authModalSubtitle.textContent = 'เพื่อใช้งานระบบแปลภาษามือเรียลไทม์และบันทึกประวัติ';
        } else {
            tabRegister.classList.add('active');
            tabRegister.setAttribute('aria-selected', 'true');
            tabLogin.classList.remove('active');
            tabLogin.setAttribute('aria-selected', 'false');
            formLogin.style.display = 'none';
            formRegister.style.display = 'flex';
            authModalTitle.textContent = 'สร้างบัญชี SignSubs ใหม่';
            authModalSubtitle.textContent = 'สมัครสมาชิกฟรีเพื่อเข้าถึงฟีเจอร์ตรวจจับภาษามือครบครัน';
        }
    }
    // Open & Close Auth Modal
    function openAuthModal(tab = 'login') {
        switchAuthTab(tab);
        authModalOverlay.classList.add('open');
        authModalOverlay.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
    }
    function closeAuthModal() {
        authModalOverlay.classList.remove('open');
        authModalOverlay.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
        hideAuthAlert();
    }
    // Event listeners for opening modal
    if (btnGive) btnGive.addEventListener('click', () => openAuthModal('login'));
    if (btnPlan) btnPlan.addEventListener('click', () => openAuthModal('register'));
    if (btnCloseAuthModal) btnCloseAuthModal.addEventListener('click', closeAuthModal);
    // Close modal when clicking overlay background
    if (authModalOverlay) {
        authModalOverlay.addEventListener('click', (e) => {
            if (e.target === authModalOverlay) {
                closeAuthModal();
            }
        });
    }
    // Tab button listeners
    if (tabLogin) tabLogin.addEventListener('click', () => switchAuthTab('login'));
    if (tabRegister) tabRegister.addEventListener('click', () => switchAuthTab('register'));
    // Toggle password visibility helpers
    function setupPasswordToggle(button, input) {
        if (!button || !input) return;
        button.addEventListener('click', () => {
            const isPassword = input.type === 'password';
            input.type = isPassword ? 'text' : 'password';
            const icon = button.querySelector('i');
            if (icon) {
                icon.className = isPassword ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye';
            }
        });
    }
    setupPasswordToggle(btnToggleLoginPwd, loginPwdInput);
    setupPasswordToggle(btnToggleRegPwd, regPwdInput);
    // Apply User Logged-in State to UI
    function applyLoggedInUser(user) {
        if (authButtonsGroup) authButtonsGroup.style.display = 'none';
        if (userProfileWidget) userProfileWidget.style.display = 'block';
        if (userDisplayName) userDisplayName.textContent = user.username || user.name || 'ผู้ใช้งาน';
        if (dropdownUsername) dropdownUsername.textContent = user.username || user.name || 'ผู้ใช้งาน';
        if (dropdownEmail) dropdownEmail.textContent = user.email || 'user@signsubs.ai';
    }
    // Apply User Logged-out State to UI
    function applyLoggedOutUser() {
        if (authButtonsGroup) authButtonsGroup.style.display = 'flex';
        if (userProfileWidget) {
            userProfileWidget.style.display = 'none';
            userProfileWidget.classList.remove('active');
        }
        localStorage.removeItem('signsubs_current_user');
        sessionStorage.removeItem('signsubs_current_user');
    }
    // Toggle User Profile Dropdown
    if (userPill) {
        userPill.addEventListener('click', (e) => {
            e.stopPropagation();
            userProfileWidget.classList.toggle('active');
        });
    }
    // Close Dropdown when clicking outside
    document.addEventListener('click', (e) => {
        if (userProfileWidget && !userProfileWidget.contains(e.target)) {
            userProfileWidget.classList.remove('active');
        }
    });
    // Handle Logout
    if (btnLogout) {
        btnLogout.addEventListener('click', async () => {
            try {
                if (!isLocalFile) {
                    await fetch(`${serverUrl}/api/logout`, { method: 'POST' });
                }
            } catch (err) {
                console.log("Logout backend request bypassed:", err);
            }
            applyLoggedOutUser();
            showToast('ออกจากระบบเรียบร้อยแล้ว');
        });
    }
    //
    function applyLoggedInUser(user) {
        if (authButtonsGroup) authButtonsGroup.style.display = 'none';
        if (userProfileWidget) userProfileWidget.style.display = 'block';
        if (userDisplayName) userDisplayName.textContent = user.username || 'ผู้ใช้งาน';
        if (dropdownUsername) dropdownUsername.textContent = user.username || 'ผู้ใช้งาน';
        if (dropdownEmail) dropdownEmail.textContent = user.email || 'user@signsubs.ai';
        console.log(user);
        // --- ควบคุมการแสดงปุ่ม ADMIN ตาม Role ---
        const adminMenuItem = document.getElementById('admin-menu-item');
        if (adminMenuItem) {
            if (user.role === 'admin') {
                adminMenuItem.style.display = 'flex'; // หรือ 'block' ตามดีไซน์เดิมของคุณ
            } else {
                adminMenuItem.style.display = 'none'; // ซ่อนถ้าไม่ใช่แอดมิน
            }
        }
    }
    // Handle Login Submit
    if (formLogin) {
        formLogin.addEventListener('submit', async (e) => {
            e.preventDefault();
            hideAuthAlert();
            const usernameInput = document.getElementById('login-username').value.trim();
            const passwordInput = document.getElementById('login-password').value;
            const rememberMe = document.getElementById('login-remember')?.checked;
            const submitBtn = document.getElementById('btn-submit-login');
            if (!usernameInput || !passwordInput) {
                showAuthAlert('กรุณากรอกชื่อผู้ใช้และรหัสผ่านให้ครบถ้วน');
                return;
            }
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังตรวจสอบ...';
            let loginSuccess = false;
            let loggedInUserData = null;
            // Attempt Supabase Login first if available
            if (supabaseClient) {
                try {
                    const { data: supaUsers, error: supaErr } = await supabaseClient
                        .from('users')
                        .select('*')
                        .or(`username.eq.${usernameInput},email.eq.${usernameInput}`)
                        .eq('password', passwordInput)
                        .limit(1);
                    if (!supaErr && supaUsers && supaUsers.length > 0) {
                        loginSuccess = true;
                        loggedInUserData = {
                            username: supaUsers[0].username || usernameInput,
                            email: supaUsers[0].email || (usernameInput.includes('@') ? usernameInput : `${usernameInput}@signsubs.ai`),
                            role: supaUsers[0].role || 'user'
                        };
                    }
                } catch (sbLoginErr) {
                    console.warn("Supabase login query skipped:", sbLoginErr);
                }
            }
            // Attempt Backend Login if not authenticated via Supabase and not local file
            if (!loginSuccess && !isLocalFile) {
                try {
                    const res = await fetch(`${serverUrl}/api/login`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ username: usernameInput, password: passwordInput })
                    });
                    const data = await res.json();
                    if (res.ok && data.success) {
                        loginSuccess = true;
                        loggedInUserData = data.user;
                    } else {
                        showAuthAlert(data.message || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
                        submitBtn.disabled = false;
                        submitBtn.innerHTML = '<span>เข้าสู่ระบบ</span> <i class="fa-solid fa-arrow-right"></i>';
                        return;
                    }
                } catch (err) {
                    console.log("Backend login unavailable, trying local fallback:", err);
                }
            }
            // Fallback: Local Authentication (Mock / Frontend mode)
            if (!loginSuccess) {
                const storedUsers = JSON.parse(localStorage.getItem('signsubs_users') || '[]');
                const foundUser = storedUsers.find(u =>
                    (u.username.toLowerCase() === usernameInput.toLowerCase() ||
                        u.email.toLowerCase() === usernameInput.toLowerCase()) &&
                    u.password === passwordInput
                );
                if (foundUser) {
                    loginSuccess = true;
                    loggedInUserData = { username: foundUser.username, email: foundUser.email };
                } else if (passwordInput.length >= 4) {
                    // Demo auto-accept if password is provided
                    loginSuccess = true;
                    loggedInUserData = {
                        username: usernameInput.includes('@') ? usernameInput.split('@')[0] : usernameInput,
                        email: usernameInput.includes('@') ? usernameInput : `${usernameInput}@signsubs.ai`
                    };
                } else {
                    showAuthAlert('รหัสผ่านต้องมีความยาวอย่างน้อย 4 ตัวอักษร');
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = '<span>เข้าสู่ระบบ</span> <i class="fa-solid fa-arrow-right"></i>';
                    return;
                }
            }
            if (loginSuccess && loggedInUserData) {
                if (rememberMe) {
                    localStorage.setItem('signsubs_current_user', JSON.stringify(loggedInUserData));
                } else {
                    sessionStorage.setItem('signsubs_current_user', JSON.stringify(loggedInUserData));
                }
                applyLoggedInUser(loggedInUserData);
                closeAuthModal();
                showToast(`ยินดีต้อนรับคุณ ${loggedInUserData.username} เข้าสู่ระบบสำเร็จ`);
                formLogin.reset();
            }
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<span>เข้าสู่ระบบ</span> <i class="fa-solid fa-arrow-right"></i>';
        });
    }
    // Handle Register Submit
    if (formRegister) {
        formRegister.addEventListener('submit', async (e) => {
            e.preventDefault();
            hideAuthAlert();
            const username = document.getElementById('reg-username').value.trim();
            const email = document.getElementById('reg-email').value.trim();
            const password = document.getElementById('reg-password').value;
            const confirmPassword = document.getElementById('reg-confirm-password').value;
            const submitBtn = document.getElementById('btn-submit-register');
            if (username.length < 3) {
                showAuthAlert('ชื่อผู้ใช้งานต้องมีความยาวอย่างน้อย 3 ตัวอักษร');
                return;
            }
            if (password.length < 6) {
                showAuthAlert('รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร');
                return;
            }
            if (password !== confirmPassword) {
                showAuthAlert('รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน');
                return;
            }
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังสร้างบัญชี...';
            let regSuccess = false;
            let newUser = { username, email };
            let supabaseRegistered = false;
            // 1. Supabase Registration (จัดการบันทึกข้อมูลผู้ใช้ทั้งหมดที่นี่)
            if (supabaseClient) {
                try {
                    const { data: sbData, error: sbError } = await supabaseClient
                        .from('users')
                        .insert([{ username, email, password }]);
                    if (sbError) {
                        console.error('Supabase registration error:', sbError);
                        if (sbError.code === '23505' || (sbError.message && sbError.message.toLowerCase().includes('duplicate'))) {
                            showAuthAlert('ชื่อผู้ใช้หรืออีเมลนี้มีอยู่ในระบบ Supabase แล้ว');
                        } else {
                            showAuthAlert('เกิดข้อผิดพลาด: ' + sbError.message);
                        }
                        submitBtn.disabled = false;
                        submitBtn.innerHTML = '<span>สมัครสมาชิก</span> <i class="fa-solid fa-user-check"></i>';
                        return;
                    } else {
                        // สมัครสมาชิกสำเร็จ
                        regSuccess = true;
                        window.location.href = 'index.html';
                    }
                } catch (sbErr) {
                    console.error("Supabase registration exception:", sbErr);
                    showAuthAlert('เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล');
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = '<span>สมัครสมาชิก</span> <i class="fa-solid fa-user-check"></i>';
                }
            } else {
                showAuthAlert('ไม่พบการเชื่อมต่อฐานข้อมูล Supabase');
                submitBtn.disabled = false;
                submitBtn.innerHTML = '<span>สมัครสมาชิก</span> <i class="fa-solid fa-user-check"></i>';
            }
            // 3. Fallback: Local storage
            if (!regSuccess) {
                const storedUsers = JSON.parse(localStorage.getItem('signsubs_users') || '[]');
                const exists = storedUsers.some(u => u.username.toLowerCase() === username.toLowerCase() || u.email.toLowerCase() === email.toLowerCase());
                if (exists) {
                    showAuthAlert('ชื่อผู้ใช้หรืออีเมลนี้มีอยู่ในระบบแล้ว');
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = '<span>สมัครสมาชิก</span> <i class="fa-solid fa-user-check"></i>';
                    return;
                }
                storedUsers.push({ username, email, password });
                localStorage.setItem('signsubs_users', JSON.stringify(storedUsers));
                regSuccess = true;
            }
            if (regSuccess) {
                localStorage.setItem('signsubs_current_user', JSON.stringify(newUser));
                applyLoggedInUser(newUser);
                closeAuthModal();
                showToast(`สร้างบัญชีสำเร็จ ยินดีต้อนรับคุณ ${newUser.username}!`);
                formRegister.reset();
            }
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<span>สมัครสมาชิก</span> <i class="fa-solid fa-user-check"></i>';
        });
    }
    // Social Auth Demo (Google & GitHub)
    if (btnSocialGoogle) {
        btnSocialGoogle.addEventListener('click', () => {
            const googleUser = {
                username: 'Google User',
                email: 'user.google@gmail.com'
            };
            localStorage.setItem('signsubs_current_user', JSON.stringify(googleUser));
            applyLoggedInUser(googleUser);
            closeAuthModal();
            showToast('เข้าสู่ระบบด้วย Google Account สำเร็จ');
        });
    }
    if (btnSocialGithub) {
        btnSocialGithub.addEventListener('click', () => {
            const githubUser = {
                username: 'GitHub Dev',
                email: 'dev@github.com'
            };
            localStorage.setItem('signsubs_current_user', JSON.stringify(githubUser));
            applyLoggedInUser(githubUser);
            closeAuthModal();
            showToast('เข้าสู่ระบบด้วย GitHub Account สำเร็จ');
        });
    }
    // Check Existing Session on Page Load
    async function checkExistingAuth() {
        if (!isLocalFile) {
            try {
                const res = await fetch(`${serverUrl}/api/me`);
                if (res.ok) {
                    const data = await res.json();
                    if (data.authenticated && data.user) {
                        applyLoggedInUser(data.user);
                        return;
                    }
                }
            } catch (err) {
                // Ignore if backend not connected
            }
        }
        // Check local storage or session storage
        const savedUserStr = localStorage.getItem('signsubs_current_user') || sessionStorage.getItem('signsubs_current_user');
        if (savedUserStr) {
            try {
                const savedUser = JSON.parse(savedUserStr);
                applyLoggedInUser(savedUser);
                return;
            } catch (e) {
                localStorage.removeItem('signsubs_current_user');
            }
        }
        // Auto-open Login Modal when user visits the site without an active session
        openAuthModal('login');
    }
    checkExistingAuth();
    // Toggle Almost Fullscreen (เกือบเต็มจอ / Theater Mode)
    function toggleTheaterMode(forceState = null) {
        if (!cameraCard) return;
        const isTheater = forceState !== null ? forceState : !cameraCard.classList.contains('theater-mode');
        if (isTheater) {
            cameraCard.classList.add('theater-mode');
            if (expandIcon) expandIcon.className = 'fa-solid fa-compress';
            if (expandText) expandText.textContent = 'ย่อขนาด';
            if (btnExpandCam) btnExpandCam.title = 'ย่อขนาดจอกล้อง (Esc)';
            showToast('ขยายจอกล้องเกือบเต็มจอ (กด Esc หรือคลิกซ้ำเพื่อย่อ)');
        } else {
            cameraCard.classList.remove('theater-mode');
            if (expandIcon) expandIcon.className = 'fa-solid fa-expand';
            if (expandText) expandText.textContent = 'ขยายเกือบเต็มจอ';
            if (btnExpandCam) btnExpandCam.title = 'ขยายเกือบเต็มจอ (F)';
            showToast('ย่อจอกล้องสู่ขนาดปกติ');
        }
    }
    if (btnExpandCam) {
        btnExpandCam.addEventListener('click', () => toggleTheaterMode());
    }
    // ==========================================================================
    // About Our Website Modal System (เกี่ยวกับเว็บของเรา)
    // ==========================================================================
    const aboutModalOverlay = document.getElementById('about-modal-overlay');
    const btnCloseAboutModal = document.getElementById('btn-close-about-modal');
    const btnAboutCloseFooter = document.getElementById('btn-about-close-footer');
    const btnAboutStartCam = document.getElementById('btn-about-start-cam');
    // Navigation and trigger buttons
    const navAbout = document.getElementById('nav-about');
    const navServices = document.getElementById('nav-services');
    const navTech = document.getElementById('nav-tech');
    const navGestures = document.getElementById('nav-gestures');
    const navContact = document.getElementById('nav-contact');
    const btnHeaderAbout = document.getElementById('btn-header-about');
    const btnHeroAbout = document.getElementById('btn-hero-about');
    const btnHeroStartCam = document.getElementById('btn-hero-start-cam');
    const cardAiTech = document.getElementById('card-ai-tech');
    const cardFeatures = document.getElementById('card-features');
    const btnPhone = document.getElementById('btn-phone');
    // Tab buttons and panes
    const aboutTabButtons = document.querySelectorAll('.about-tab-btn');
    const aboutTabPanes = document.querySelectorAll('.about-tab-pane');
    // Function to switch tab inside About Modal
    function switchAboutTab(targetTabId) {
        if (!targetTabId) return;
        aboutTabButtons.forEach(btn => {
            const tabId = btn.getAttribute('data-tab');
            if (tabId === targetTabId) {
                btn.classList.add('active');
                btn.setAttribute('aria-selected', 'true');
            } else {
                btn.classList.remove('active');
                btn.setAttribute('aria-selected', 'false');
            }
        });
        aboutTabPanes.forEach(pane => {
            if (pane.id === targetTabId) {
                pane.classList.add('active');
            } else {
                pane.classList.remove('active');
            }
        });
        const modalBody = document.querySelector('.about-modal-body');
        if (modalBody) modalBody.scrollTop = 0;
    }
    // Function to open About Modal with a specific tab
    function openAboutModal(targetTabId = 'tab-overview') {
        if (!aboutModalOverlay) return;
        switchAboutTab(targetTabId);
        aboutModalOverlay.classList.add('open');
        aboutModalOverlay.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
    }
    // Function to close About Modal
    function closeAboutModal() {
        if (!aboutModalOverlay) return;
        aboutModalOverlay.classList.remove('open');
        aboutModalOverlay.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
    }
    // Click listeners on tab buttons
    aboutTabButtons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            const tabId = btn.getAttribute('data-tab');
            switchAboutTab(tabId);
        });
    });
    // Event listeners to open modal from various triggers
    if (navAbout) {
        navAbout.addEventListener('click', (e) => {
            e.preventDefault();
            openAboutModal('tab-overview');
        });
    }
    if (navServices) {
        navServices.addEventListener('click', (e) => {
            e.preventDefault();
            openAboutModal('tab-services');
        });
    }
    if (navTech) {
        navTech.addEventListener('click', (e) => {
            e.preventDefault();
            openAboutModal('tab-tech');
        });
    }
    if (navGestures) {
        navGestures.addEventListener('click', (e) => {
            e.preventDefault();
            openAboutModal('tab-guide');
        });
    }
    if (navContact) {
        navContact.addEventListener('click', (e) => {
            e.preventDefault();
            openAboutModal('tab-contact');
        });
    }
    if (btnHeaderAbout) {
        btnHeaderAbout.addEventListener('click', (e) => {
            e.preventDefault();
            openAboutModal('tab-overview');
        });
    }
    if (btnHeroAbout) {
        btnHeroAbout.addEventListener('click', (e) => {
            e.preventDefault();
            openAboutModal('tab-overview');
        });
    }
    if (cardAiTech) {
        cardAiTech.addEventListener('click', () => openAboutModal('tab-tech'));
        cardAiTech.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openAboutModal('tab-tech');
            }
        });
    }
    if (cardFeatures) {
        cardFeatures.addEventListener('click', () => openAboutModal('tab-services'));
        cardFeatures.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openAboutModal('tab-services');
            }
        });
    }
    if (btnPhone) {
        btnPhone.addEventListener('click', (e) => {
            e.preventDefault();
            openAboutModal('tab-contact');
        });
    }
    // Modal Close Triggers
    if (btnCloseAboutModal) {
        btnCloseAboutModal.addEventListener('click', closeAboutModal);
    }
    if (btnAboutCloseFooter) {
        btnAboutCloseFooter.addEventListener('click', closeAboutModal);
    }
    if (aboutModalOverlay) {
        aboutModalOverlay.addEventListener('click', (e) => {
            if (e.target === aboutModalOverlay) {
                closeAboutModal();
            }
        });
    }
    // CTA: Start Camera from Hero or inside About Modal
    function handleStartCameraCTA() {
        closeAboutModal();
        if (cameraCard) {
            cameraCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        if (!isCameraRunning) {
            startClientWebcam(currentFacingMode);
        } else {
            showToast('กล้องกำลังทำงานอยู่แล้ว พร้อมตรวจจับภาษามือ');
        }
    }
    if (btnHeroStartCam) {
        btnHeroStartCam.addEventListener('click', handleStartCameraCTA);
    }
    if (btnAboutStartCam) {
        btnAboutStartCam.addEventListener('click', handleStartCameraCTA);
    }
    // Keyboard shortcuts: 'Escape' to close modals or exit fullscreen, 'F' to toggle fullscreen
    document.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        if (e.key === 'Escape') {
            if (aboutModalOverlay && aboutModalOverlay.classList.contains('open')) {
                closeAboutModal();
                return;
            }
            if (authModalOverlay && authModalOverlay.classList.contains('open')) {
                closeAuthModal();
                return;
            }
            if (cameraCard && cameraCard.classList.contains('theater-mode')) {
                toggleTheaterMode(false);
            }
        } else if (e.key === 'f' || e.key === 'F') {
            toggleTheaterMode();
        }
    });
    // Start App
    initCamera();
// Dynamic Gestures Vocabulary Loader for index.html
    // =========================================================================
    let cachedGesturesList = [];
    const publicGesturesGrid = document.getElementById('public-gestures-grid');
    const gestureSearchInput = document.getElementById('gesture-search-input');
    const supportedGesturesCount = document.getElementById('supported-gestures-count');
    async function loadPublicGestures() {
        if (!publicGesturesGrid) return;
        try {
            const [gestureResponse, modelResponse] = await Promise.all([
                fetch(`${serverUrl}/api/gestures`),
                fetch(`${serverUrl}/api/model-info`)
            ]);
            if (!gestureResponse.ok || !modelResponse.ok) throw new Error('Cannot load model vocabulary');
            const data = await gestureResponse.json();
            const modelInfo = await modelResponse.json();
            const supportedLabels = new Set(modelInfo.labels || []);
            cachedGesturesList = (data.gestures || []).filter(gesture =>
                gesture.model_supported && supportedLabels.has(gesture.name_th)
            );
            if (supportedGesturesCount) {
                supportedGesturesCount.textContent = cachedGesturesList.length;
            }
            renderPublicGestures(cachedGesturesList);
        } catch (err) {
            console.warn('Failed to fetch public gestures:', err);
            publicGesturesGrid.innerHTML = `
                <div style="grid-column: 1 / -1; text-align: center; padding: 24px; color: var(--text-tertiary);">
                    <i class="fa-solid fa-circle-exclamation" style="font-size: 1.5rem; color: var(--accent-yellow); margin-bottom: 8px;"></i>
                    <p>ไม่สามารถโหลดคลังคำศัพท์จากเซิร์ฟเวอร์ได้ในขณะนี้</p>
                </div>
            `;
        }
    }
    function renderPublicGestures(gestures) {
        if (!publicGesturesGrid) return;
        if (!gestures || gestures.length === 0) {
            publicGesturesGrid.innerHTML = `
                <div style="grid-column: 1 / -1; text-align: center; padding: 24px; color: var(--text-tertiary);">
                    <p>ไม่พบคำศัพท์ที่ตรงกับการค้นหา</p>
                </div>
            `;
            return;
        }
        publicGesturesGrid.innerHTML = gestures.map((g, idx) => {
            const isNull = g.gesture_key === 'null_act' || g.name_th === 'null_act';
            const badgeIcon = isNull ? '<i class="fa-solid fa-hand-point-down"></i>' : (idx + 1);
            const titleTh = isNull ? 'Blank (ท่าพักมือ)' : g.name_th;
            const desc = isNull ? 'เอามือลงหรือไม่ทำท่าทาง เพื่อพักระบบชั่วคราว' : (g.description || `ภาษามือไทย: ${g.name_th}`);
            const categoryTag = g.category ? `<span style="font-size: 0.72rem; padding: 2px 6px; border-radius: 6px; background: rgba(99,102,241,0.15); color: #a5b4fc; margin-left: 6px;">${g.category}</span>` : '';
            return `
                <div class="gesture-badge-card ${isNull ? 'blank-card' : ''}" style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; background: rgba(255,255,255,0.03); border: 1px solid var(--glass-border); border-radius: 14px; transition: all 0.2s ease;">
                    <span class="gesture-code" style="min-width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center; border-radius: 8px; background: rgba(99,102,241,0.2); color: #818cf8; font-weight: 700; font-size: 0.85rem;">
                        ${badgeIcon}
                    </span>
                    <div class="gesture-info" style="display: flex; flex-direction: column; gap: 2px;">
                        <strong style="font-size: 0.95rem; color: #fff;">${titleTh} ${categoryTag}</strong>
                        <span style="font-size: 0.8rem; color: var(--text-secondary);">${desc}</span>
                    </div>
                </div>
            `;
        }).join('');
    }
    if (gestureSearchInput) {
        gestureSearchInput.addEventListener('input', (e) => {
            const q = e.target.value.toLowerCase().trim();
            if (!q) {
                renderPublicGestures(cachedGesturesList);
            } else {
                const filtered = cachedGesturesList.filter(g => 
                    (g.name_th && g.name_th.toLowerCase().includes(q)) ||
                    (g.name_en && g.name_en.toLowerCase().includes(q)) ||
                    (g.category && g.category.toLowerCase().includes(q)) ||
                    (g.description && g.description.toLowerCase().includes(q))
                );
                renderPublicGestures(filtered);
            }
        });
    }
    // Auto-fetch gestures when Gestures tab or modal is opened
    if (navGestures) {
        navGestures.addEventListener('click', () => {
            if (cachedGesturesList.length === 0) loadPublicGestures();
        });
    }
    // Initial load
    loadPublicGestures();
    // =========================================================================
    // Translation History Modal & Profile Modal Integration
    // =========================================================================
    const historyModalOverlay = document.getElementById('history-modal-overlay');
    const btnCloseHistoryModal = document.getElementById('btn-close-history-modal');
    const btnHistoryRefresh = document.getElementById('btn-history-refresh');
    const historyContent = document.getElementById('history-modal-content');
    const menuHistory = document.getElementById('menu-history');
    const profileModalOverlay = document.getElementById('profile-modal-overlay');
    const btnCloseProfileModal = document.getElementById('btn-close-profile-modal');
    const menuProfile = document.getElementById('menu-profile');
    const profileBtnGotoAdmin = document.getElementById('profile-btn-goto-admin');
    async function loadTranslationHistory() {
        if (!historyContent) return;
        historyContent.innerHTML = '<p style="text-align: center; color: var(--text-tertiary); padding: 20px;"><i class="fa-solid fa-spinner fa-spin"></i> กำลังโหลดประวัติการแปล...</p>';
        try {
            const res = await fetch(`${serverUrl}/api/my/translations`);
            const data = await res.json();
            const list = data.translations || [];
            if (list.length === 0) {
                historyContent.innerHTML = '<p style="text-align: center; color: var(--text-tertiary); padding: 24px;">ยังไม่มีประวัติการแปลภาษามือของคุณในระบบ</p>';
                return;
            }
            historyContent.innerHTML = `
                <table style="width: 100%; border-collapse: collapse; font-size: 0.88rem; color: #cbd5e1;">
                    <thead>
                        <tr style="border-bottom: 1px solid rgba(255,255,255,0.1); color: #94a3b8; text-align: left;">
                            <th style="padding: 8px 10px;">คำแปลภาษามือ</th>
                            <th style="padding: 8px 10px;">ความมั่นใจ</th>
                            <th style="padding: 8px 10px; text-align: right;">เวลา</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${list.map(t => `
                            <tr style="border-bottom: 1px solid rgba(255,255,255,0.04);">
                                <td style="padding: 10px;"><strong style="color: #fff; font-size: 0.95rem;">${t.translation_text}</strong> <span style="font-size: 0.75rem; color: #818cf8; font-family: monospace;">(${t.gesture_name})</span></td>
                                <td style="padding: 10px;"><span style="color: ${t.confidence >= 90 ? '#10b981' : '#f59e0b'}; font-weight: 600;">${t.confidence}%</span></td>
                                <td style="padding: 10px; text-align: right; color: var(--text-tertiary); font-size: 0.8rem;">${t.timestamp}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            `;
        } catch (err) {
            historyContent.innerHTML = '<p style="text-align: center; color: var(--danger); padding: 20px;">ไม่สามารถโหลดประวัติการแปลได้</p>';
        }
    }
    if (menuHistory) {
        menuHistory.addEventListener('click', (e) => {
            e.preventDefault();
            if (userProfileWidget) userProfileWidget.classList.remove('active');
            if (historyModalOverlay) {
                historyModalOverlay.classList.add('open');
                historyModalOverlay.setAttribute('aria-hidden', 'false');
                loadTranslationHistory();
            }
        });
    }
    if (btnCloseHistoryModal) {
        btnCloseHistoryModal.addEventListener('click', () => {
            if (historyModalOverlay) {
                historyModalOverlay.classList.remove('open');
                historyModalOverlay.setAttribute('aria-hidden', 'true');
            }
        });
    }
    if (btnHistoryRefresh) {
        btnHistoryRefresh.addEventListener('click', loadTranslationHistory);
    }
    if (menuProfile) {
        menuProfile.addEventListener('click', (e) => {
            e.preventDefault();
            if (userProfileWidget) userProfileWidget.classList.remove('active');
            const savedUserStr = localStorage.getItem('signsubs_current_user') || sessionStorage.getItem('signsubs_current_user');
            let user = { username: 'Guest', email: 'user@signsubs.ai', role: 'user' };
            if (savedUserStr) {
                try { user = JSON.parse(savedUserStr); } catch (e) {}
            }
            const avatar = document.getElementById('profile-avatar-display');
            const uName = document.getElementById('profile-username-val');
            const uMail = document.getElementById('profile-email-val');
            const uRole = document.getElementById('profile-role-val');
            if (avatar) avatar.textContent = (user.username || 'U').substring(0, 2).toUpperCase();
            if (uName) uName.textContent = user.username || 'Guest';
            if (uMail) uMail.textContent = user.email || 'user@signsubs.ai';
            if (uRole) {
                uRole.textContent = user.role === 'admin' ? 'ผู้ดูแลระบบ (Admin)' : 'สมาชิกทั่วไป (Member)';
                uRole.style.color = user.role === 'admin' ? '#f59e0b' : '#818cf8';
            }
            if (profileBtnGotoAdmin) {
                profileBtnGotoAdmin.style.display = user.role === 'admin' ? 'inline-flex' : 'none';
            }
            if (profileModalOverlay) {
                profileModalOverlay.classList.add('open');
                profileModalOverlay.setAttribute('aria-hidden', 'false');
            }
        });
    }
    if (btnCloseProfileModal) {
        btnCloseProfileModal.addEventListener('click', () => {
            if (profileModalOverlay) {
                profileModalOverlay.classList.remove('open');
                profileModalOverlay.setAttribute('aria-hidden', 'true');
            }
        });
    }
    // Close overlays when clicking outside
    [historyModalOverlay, profileModalOverlay].forEach(overlay => {
        if (overlay) {
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) {
                    overlay.classList.remove('open');
                    overlay.setAttribute('aria-hidden', 'true');
                }
            });
        }
    });
    // Load Public Settings from Backend Admin
    async function loadPublicSettings() {
        try {
            const res = await fetch(`${serverUrl}/api/settings`);
            if (!res.ok) return;
            const settings = await res.json();
            if (settings.announcement && settings.announcement.trim()) {
                console.log("[Notice] Announcement from Admin:", settings.announcement);
            }
        } catch (e) {
            // Ignore offline
        }
    }
    loadPublicSettings();
});
