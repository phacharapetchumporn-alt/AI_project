import cv2
import numpy as np
import os
import time
import datetime
import sys
import shutil
import urllib.request

# =========================
# Windows Console UTF-8 Support
# =========================
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

# =========================
# MediaPipe Tasks API (mediapipe >= 0.10.x)
# =========================
import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision as mp_vision

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
_ROOT_DIR   = os.path.abspath(os.path.join(_SCRIPT_DIR, ".."))
MODEL_NAME  = "hand_landmarker.task"
MODEL_URL   = (
    "https://storage.googleapis.com/mediapipe-models/"
    "hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"
)

# ตรวจสอบว่ามีไฟล์ hand_landmarker.task อยู่ในเครื่องหรือไม่
candidate_paths = [
    os.path.join(_SCRIPT_DIR, MODEL_NAME),
    os.path.join(_SCRIPT_DIR, "..", MODEL_NAME),
    os.path.join(os.getcwd(), MODEL_NAME),
    os.path.join(os.path.expanduser("~"), "Downloads", MODEL_NAME),
    os.path.join(os.environ.get("USERPROFILE", ""), "Downloads", MODEL_NAME),
]

model_path = None
for p in candidate_paths:
    if p and os.path.exists(p) and os.path.getsize(p) > 100000:
        model_path = os.path.abspath(p)
        break

dest_path = os.path.join(_SCRIPT_DIR, MODEL_NAME)

if not model_path:
    print(f"[INFO] กำลังดาวน์โหลด {MODEL_NAME} (~8 MB) จาก Google Storage...")
    try:
        urllib.request.urlretrieve(MODEL_URL, dest_path)
        print(f"[OK] ดาวน์โหลดสำเร็จ: {dest_path}")
        model_path = dest_path
    except Exception as e:
        print("=" * 60)
        print(f"[ERROR] ไม่สามารถดาวน์โหลด {MODEL_NAME} ได้อัตโนมัติ: {e}")
        print("\nวิธีแก้ไข:")
        print("1. เปิด PowerShell หรือ Command Prompt แล้วรัน:")
        print(f'   curl.exe -L -o "{dest_path}" "{MODEL_URL}"')
        print("2. หรือเปิดเบราว์เซอร์ดาวน์โหลดโดยตรงจาก:")
        print(f"   {MODEL_URL}")
        print(f"   แล้วนำไฟล์ hand_landmarker.task มาวางที่: {_SCRIPT_DIR}")
        print("=" * 60)
        sys.exit(1)
elif model_path != dest_path:
    try:
        shutil.copy2(model_path, dest_path)
        model_path = dest_path
    except Exception:
        pass

# โหลด HandLandmarker model
_base_opts = mp_python.BaseOptions(model_asset_path=model_path)
_opts = mp_vision.HandLandmarkerOptions(
    base_options=_base_opts,
    running_mode=mp_vision.RunningMode.IMAGE,
    num_hands=2,
    min_hand_detection_confidence=0.55,
    min_hand_presence_confidence=0.55,
    min_tracking_confidence=0.55,
)
landmarker = mp_vision.HandLandmarker.create_from_options(_opts)

# Hand connections สำหรับวาดเส้น skeleton
HAND_CONNECTIONS = [
    (0, 1), (1, 2), (2, 3), (3, 4),
    (0, 5), (5, 6), (6, 7), (7, 8),
    (0, 9), (9, 10), (10, 11), (11, 12),
    (0, 13), (13, 14), (14, 15), (15, 16),
    (0, 17), (17, 18), (18, 19), (19, 20),
    (5, 9), (9, 13), (13, 17),
]

# =========================
# ตั้งค่าพื้นฐาน
# =========================
SEQUENCE_LENGTH      = 30                                 # จำนวนเฟรมต่อ 1 sample
NUMBER_OF_SEQUENCES  = 100                                # จำนวน sample ต่อคำ
DATA_PATH            = os.path.join(_ROOT_DIR, "dataset")    # โฟลเดอร์เก็บข้อมูล
DELAY_BETWEEN_RECORD = 1.5                                # วินาทีพักระหว่างรอบ
REQUIRE_HAND         = True                               # True = ต้องพบมือก่อนจึงบันทึก

# =========================
# กรอก Label ตอน Runtime
# =========================
print("=" * 50)
print("   Sign Language Data Collector (MediaPipe Tasks)")
print("=" * 50)
LABEL = input("กรอก Label (คำศัพท์) ที่ต้องการเก็บข้อมูล: ").strip()
if not LABEL:
    print("ERROR: กรุณากรอก Label ก่อน")
    landmarker.close()
    sys.exit(1)

timestamp  = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
label_path = os.path.join(DATA_PATH, f"{LABEL}_{timestamp}")
os.makedirs(label_path, exist_ok=True)

sequence_count     = 0
bad_frames_skipped = 0

print(f"\n✅ โฟลเดอร์บันทึก: {label_path}")
print("กด [S] = เริ่ม/หยุดอัดอัตโนมัติ | กด [Q] = ออก\n")

# =========================
# Helper Functions
# =========================

def detect_hands(frame_rgb: np.ndarray):
    """ส่ง RGB frame เข้า landmarker แล้วคืน HandLandmarkerResult"""
    mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=frame_rgb)
    return landmarker.detect(mp_image)


def extract_features(result):
    """
    แปลง result -> list 126 floats (left 63 + right 63)
    คืน (features, has_hand)
    """
    left_hand  = [0.0] * 63
    right_hand = [0.0] * 63
    has_hand   = len(result.hand_landmarks) > 0

    for i, hand_lms in enumerate(result.hand_landmarks):
        lm_list = []
        for lm in hand_lms:
            lm_list.extend([float(lm.x), float(lm.y), float(lm.z)])
        try:
            label = result.handedness[i][0].category_name  # 'Left' หรือ 'Right'
        except (IndexError, AttributeError):
            label = "Right"
        if label == "Left":
            left_hand = lm_list
        else:
            right_hand = lm_list

    return left_hand + right_hand, has_hand


def draw_hand_landmarks(frame, result):
    """วาด skeleton มือลงบน frame (BGR)"""
    h, w = frame.shape[:2]
    for hand_lms in result.hand_landmarks:
        pts = [(int(lm.x * w), int(lm.y * h)) for lm in hand_lms]
        for s, e in HAND_CONNECTIONS:
            if s < len(pts) and e < len(pts):
                cv2.line(frame, pts[s], pts[e], (0, 220, 80), 2, cv2.LINE_AA)
        for idx, pt in enumerate(pts):
            r = 5 if idx in (4, 8, 12, 16, 20) else 3
            cv2.circle(frame, pt, r, (0, 220, 80), -1, cv2.LINE_AA)
            cv2.circle(frame, pt, r, (255, 255, 255), 1, cv2.LINE_AA)


def draw_progress_bar(frame, x, y, w, h, progress,
                       color_fill=(0, 200, 100), color_bg=(60, 60, 60)):
    cv2.rectangle(frame, (x, y), (x + w, y + h), color_bg, -1)
    fill_w = int(w * progress)
    if fill_w > 0:
        cv2.rectangle(frame, (x, y), (x + fill_w, y + h), color_fill, -1)
    cv2.rectangle(frame, (x, y), (x + w, y + h), (200, 200, 200), 1)


def draw_ui(frame, fps, seq_count, is_recording, has_hand):
    h, w = frame.shape[:2]

    # แถบด้านบน
    overlay = frame.copy()
    cv2.rectangle(overlay, (0, 0), (w, 55), (20, 20, 20), -1)
    cv2.addWeighted(overlay, 0.7, frame, 0.3, 0, frame)

    cv2.putText(frame, f"Label: [{LABEL}]", (10, 22),
                cv2.FONT_HERSHEY_SIMPLEX, 0.7, (80, 220, 80), 2)
    cv2.putText(frame, f"FPS: {fps:.0f}", (w - 100, 22),
                cv2.FONT_HERSHEY_SIMPLEX, 0.6, (200, 200, 200), 1)

    hand_color = (0, 220, 80) if has_hand else (0, 80, 220)
    hand_text  = "HAND: OK" if has_hand else "HAND: --"
    cv2.putText(frame, hand_text, (w - 160, 45),
                cv2.FONT_HERSHEY_SIMPLEX, 0.5, hand_color, 1)

    # แถบด้านล่าง
    overlay2 = frame.copy()
    cv2.rectangle(overlay2, (0, h - 70), (w, h), (20, 20, 20), -1)
    cv2.addWeighted(overlay2, 0.75, frame, 0.25, 0, frame)

    progress = seq_count / NUMBER_OF_SEQUENCES
    bar_color = (0, 180, 90) if not is_recording else (0, 80, 220)
    draw_progress_bar(frame, 10, h - 60, w - 20, 18, progress, bar_color)

    cv2.putText(frame,
                f"Samples: {seq_count} / {NUMBER_OF_SEQUENCES}  ({progress*100:.0f}%)",
                (10, h - 68), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (200, 200, 200), 1)

    if is_recording:
        status_text  = ">>> AUTO RECORDING <<<"
        status_color = (0, 80, 255)
        if int(time.time() * 2) % 2 == 0:
            cv2.putText(frame, status_text, (10, h - 18),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.65, status_color, 2)
    else:
        cv2.putText(frame, "READY  [S]=Start  [Q]=Quit", (10, h - 18),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, (120, 220, 120), 1)

    return frame


def open_camera():
    """
    เปิดกล้องเว็บแคม โดยลองทั้ง DirectShow (CAP_DSHOW) และ Default
    พร้อมสแกน Camera Index 0, 1, 2 และอ่าน warm-up frames
    """
    backends = []
    if sys.platform == "win32":
        backends.append(("DirectShow (CAP_DSHOW)", cv2.CAP_DSHOW))
    backends.append(("Default (CAP_ANY)", cv2.CAP_ANY))

    for backend_name, backend in backends:
        for idx in (0, 1, 2):
            try:
                cap = cv2.VideoCapture(idx, backend)
            except Exception:
                continue

            if not cap.isOpened():
                cap.release()
                continue

            cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)

            # ลองอ่าน warm-up frames 10 ครั้ง
            frame_ok = False
            for _ in range(10):
                ret, test_frame = cap.read()
                if ret and test_frame is not None and test_frame.size > 0:
                    frame_ok = True
                    break
                time.sleep(0.05)

            if frame_ok:
                print(f"[OK] เชื่อมต่อกล้องสำเร็จ: Camera Index {idx} [{backend_name}]")
                return cap
            else:
                cap.release()

    return None


# =========================
# Camera Setup
# =========================
print("[INFO] กำลังค้นหาและเชื่อมต่อกล้องเว็บแคม...")
cap = open_camera()

if cap is None:
    print("=" * 60)
    print("❌ [ERROR] ไม่สามารถอ่านภาพจากกล้องเว็บแคมได้!")
    print("\nสาเหตุที่เป็นไปได้มากที่สุดและแนวทางแก้ไข:")
    print("1. 🔒 มีโปรแกรมอื่นเปิดกล้องค้างอยู่ (เช่น หน้าเว็บ https://localhost:5000 ในเบราว์เซอร์, Zoom, Teams, OBS)")
    print("   👉 ให้ปิดแท็บเบราว์เซอร์หรือโปรแกรมอื่นที่ใช้กล้องอยู่ แล้วลองใหม่อีกครั้ง")
    print("2. 🔌 กล้องไม่ได้อยู่ที่ Index 0 (สคริปต์ได้ลองสแกน Index 0, 1, 2 แล้วแต่ยังไม่ได้รับภาพ)")
    print("   👉 ตรวจสอบว่าสายเชื่อมต่อกล้องหรือสวิตช์ปิดหน้ากล้องบนโน้ตบุ๊กเปิดอยู่หรือไม่")
    print("3. 🛡️ สิทธิ์การเข้าถึงกล้องบน Windows (Privacy Settings)")
    print('   👉 ไปที่ Settings > Privacy & security > Camera > เปิด "Let desktop apps access your camera"')
    print("=" * 60)
    landmarker.close()
    sys.exit(1)

is_recording_mode = False
prev_time = time.time()
consecutive_read_failures = 0
MAX_READ_FAILURES = 30

# =========================
# Main Loop
# =========================
try:
    while cap.isOpened():
        success, frame = cap.read()
        if not success or frame is None:
            consecutive_read_failures += 1
            if consecutive_read_failures >= MAX_READ_FAILURES:
                print("\n[WARN] ไม่สามารถอ่านภาพจากกล้องได้อย่างต่อเนื่อง (หลุดการเชื่อมต่อ)")
                break
            time.sleep(0.02)
            continue

        consecutive_read_failures = 0

        curr_time = time.time()
        fps = 1.0 / max(curr_time - prev_time, 1e-6)
        prev_time = curr_time

        display_frame = cv2.flip(frame, 1)
        rgb = cv2.cvtColor(display_frame, cv2.COLOR_BGR2RGB)

        result   = detect_hands(rgb)
        has_hand = len(result.hand_landmarks) > 0

        if has_hand:
            draw_hand_landmarks(display_frame, result)

        display_frame = draw_ui(display_frame, fps, sequence_count,
                                is_recording_mode, has_hand)

        cv2.imshow("Sign Language Data Collector", display_frame)

        key = cv2.waitKey(1) & 0xFF

        if key == ord("q") or key == 27:
            print("\n[INFO] ผู้ใช้ออกจากโปรแกรม")
            break
        elif key == ord("s"):
            is_recording_mode = not is_recording_mode
            state_str = "เริ่มอัดอัตโนมัติ" if is_recording_mode else "หยุดชั่วคราว"
            print(f"[STATUS] {state_str}")

        if not is_recording_mode:
            continue

        if sequence_count >= NUMBER_OF_SEQUENCES:
            print(f"\n✅ คำว่า '{LABEL}' เก็บครบ {NUMBER_OF_SEQUENCES} samples แล้ว!")
            is_recording_mode = False
            continue

        # 1. Countdown
        start_delay = time.time()
        cancelled   = False

        while time.time() - start_delay < DELAY_BETWEEN_RECORD:
            ret, cd_frame = cap.read()
            if not ret or cd_frame is None:
                time.sleep(0.02)
                continue

            cd_frame  = cv2.flip(cd_frame, 1)
            time_left = DELAY_BETWEEN_RECORD - (time.time() - start_delay)

            overlay = cd_frame.copy()
            cv2.rectangle(overlay, (0, 0),
                          (cd_frame.shape[1], cd_frame.shape[0]), (0, 0, 0), -1)
            cv2.addWeighted(overlay, 0.3, cd_frame, 0.7, 0, cd_frame)

            cv2.putText(cd_frame, "GET READY",
                        (180, 200), cv2.FONT_HERSHEY_SIMPLEX, 1.5, (255, 200, 0), 3)
            cv2.putText(cd_frame, f"{time_left:.1f}s",
                        (270, 280), cv2.FONT_HERSHEY_SIMPLEX, 2.5, (0, 220, 255), 4)
            cv2.putText(cd_frame,
                        f"Sample {sequence_count + 1} / {NUMBER_OF_SEQUENCES}",
                        (160, 340), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (200, 200, 200), 2)

            cv2.imshow("Sign Language Data Collector", cd_frame)
            k = cv2.waitKey(1) & 0xFF
            if k == ord("q") or k == 27 or k == ord("s"):
                is_recording_mode = False
                cancelled = True
                break

        if cancelled:
            continue

        # 2. บันทึกข้อมูล SEQUENCE_LENGTH เฟรม (30 เฟรม)
        sequence         = []
        frame_hand_count = 0

        for frame_number in range(SEQUENCE_LENGTH):
            ret, rec_frame = cap.read()
            if not ret or rec_frame is None:
                # retry เล็กน้อยหากเฟรมสะดุด
                for _ in range(5):
                    time.sleep(0.01)
                    ret, rec_frame = cap.read()
                    if ret and rec_frame is not None:
                        break
                if not ret or rec_frame is None:
                    print(f"⚠️ [เตือน] กล้องหยุดส่งสัญญาณที่เฟรม {frame_number + 1}/{SEQUENCE_LENGTH}")
                    break

            rec_flipped = cv2.flip(rec_frame, 1)
            rec_rgb     = cv2.cvtColor(rec_flipped, cv2.COLOR_BGR2RGB)

            rec_result = detect_hands(rec_rgb)
            features, has_hand_this_frame = extract_features(rec_result)

            if has_hand_this_frame:
                frame_hand_count += 1
                draw_hand_landmarks(rec_flipped, rec_result)

            sequence.append(features)

            # HUD ระหว่างบันทึก
            progress_ratio = (frame_number + 1) / SEQUENCE_LENGTH
            draw_progress_bar(rec_flipped, 10, rec_flipped.shape[0] - 30,
                              rec_flipped.shape[1] - 20, 15, progress_ratio,
                              color_fill=(0, 80, 255))
            cv2.putText(rec_flipped,
                        f"REC {sequence_count + 1}/{NUMBER_OF_SEQUENCES}"
                        f"  Frame {frame_number + 1}/{SEQUENCE_LENGTH}",
                        (10, rec_flipped.shape[0] - 38),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0, 80, 255), 1)
            cv2.putText(rec_flipped, "● REC", (10, 30),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 255), 2)

            cv2.imshow("Sign Language Data Collector", rec_flipped)
            cv2.waitKey(1)

        # 3. ตรวจสอบคุณภาพและบันทึก
        if len(sequence) == SEQUENCE_LENGTH:
            hand_ratio = frame_hand_count / SEQUENCE_LENGTH

            if REQUIRE_HAND and hand_ratio < 0.5:
                bad_frames_skipped += 1
                print(f"⚠️  [ข้าม] ตรวจพบมือเพียง {hand_ratio*100:.0f}%"
                      f" ({frame_hand_count}/{SEQUENCE_LENGTH} เฟรม) → ไม่บันทึกรอบนี้")
            else:
                filename = os.path.join(label_path, f"{sequence_count}.npy")
                np.save(filename, np.array(sequence, dtype=np.float32))
                sequence_count += 1
                print(f"✅ [{sequence_count:3d}/{NUMBER_OF_SEQUENCES}]"
                      f" บันทึก: {filename}  (hand={hand_ratio*100:.0f}%)")

finally:
    # =========================
    # สรุปผลและปิดทรัพยากร
    # =========================
    print("\n" + "=" * 50)
    print(f"  สรุปผลการเก็บข้อมูล: [{LABEL}]")
    print("=" * 50)
    print(f"  ✅ บันทึกสำเร็จ            : {sequence_count} samples")
    print(f"  ⚠️  ข้ามเนื่องจาก no-hand  : {bad_frames_skipped} samples")
    print(f"  📁 โฟลเดอร์ที่บันทึก        : {label_path}")
    print("=" * 50)

    try:
        landmarker.close()
    except Exception:
        pass
    try:
        cap.release()
    except Exception:
        pass
    try:
        cv2.destroyAllWindows()
    except Exception:
        pass
