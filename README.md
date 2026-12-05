---
title: SignSubs AI - Real-time Sign Language Recognition
emoji: 🤟
colorFrom: indigo
colorTo: purple
sdk: docker
app_port: 7860
pinned: false
---

# SignSubs AI - Sign Language Gesture Recognition (Transformer Encoder + MediaPipe)

ระบบจดจำสัญลักษณ์มือและท่าทางการเคลื่อนไหวแบบเรียลไทม์ (Real-time Sign Language / Gesture Recognition System) โดยใช้เทคโนโลยีตรวจจับพิกัดข้อต่อมือ **MediaPipe** ร่วมกับโมเดลโครงข่ายประสาทเทียม **Transformer Encoder (Positional Encoding + Attention Pooling)** บนเฟรมเวิร์ก **PyTorch** พร้อมเว็บแอปพลิเคชัน **Flask Web Dashboard** (โดย `realtime_predict.py` ยังคงรองรับโมเดล `BiLSTMModel` และ `BiLSTMAttentionModel` รุ่นเดิมเพื่อความเข้ากันได้ย้อนหลัง)

---


## 📌 ขอบเขตของโปรเจกต์ (Project Scope)

โปรเจกต์นี้มีขอบเขตครอบคลุมตั้งแต่กระบวนการเก็บรวบรวมข้อมูลดิบ (Data Acquisition), การสร้างและฝึกสอนโมเดลปัญญาประดิษฐ์ (Deep Learning Model), การประเมินผล (Evaluation), ไปจนถึงการทำนายผลสดผ่านเว็บและเดสก์ท็อป (Real-time Inference & Web Dashboard) ดังรายละเอียดต่อไปนี้:

### 1. การดึงลักษณะเด่นและการเก็บข้อมูล (Feature Extraction & Data Collection)
* **การตรวจจับข้อต่อมือ (Hand Landmarks Detection):**
  * **การเก็บชุดข้อมูล (`Ai_model/collect_data.py`):** ใช้ **MediaPipe Tasks API (`HandLandmarker`)** ร่วมกับไฟล์โมเดล `Ai_model/hand_landmarker.task` เพื่อดึงพิกัดมือทั้งสองข้าง
  * **การใช้งานผ่านเว็บเบราว์เซอร์ (`static/js/app.js`):** ใช้ **MediaPipe Holistic** บนเบราว์เซอร์เพื่อตรวจจับ Skeleton และส่งพิกัดมือ 126 ค่ามายังเซิร์ฟเวอร์ผ่าน `/api/predict_landmarks`
* **โครงสร้างของลักษณะเด่น (Feature Dimension):** แต่ละข้างจะดึงจุดเชื่อมต่อออกมาทั้งหมด 21 จุด ซึ่งแต่ละจุดจะมีพิกัด 3 มิติ (x, y, z)
  * คำนวณเป็น: $21 \text{ จุด} \times 3 \text{ แกน} = 63$ พิกัดต่อข้าง
  * เมื่อรวมสองมือ (มือซ้ายตามด้วยมือขวา) จะเท่ากับ $63 + 63 = 126$ พิกัดต่อเฟรม
* **การจัดเก็บข้อมูลการเคลื่อนไหว (Sequential Data):** บันทึกข้อมูลการเคลื่อนไหวเป็นลำดับเวลา (Temporal Sequence) โดยกำหนดให้ **1 ตัวอย่าง (Sample) ประกอบด้วย 30 เฟรมติดต่อกัน** (Sequence Length = 30) ซึ่งมีมิติข้อมูลเท่ากับ $30 \times 126$
* **คลาสและหมวดหมู่การทำนาย (Target Classes):** โมเดลปัจจุบันใน `models/label_encoder.pkl` รองรับการจดจำทั้งหมด **58 คลาส** ประกอบด้วยคำศัพท์ภาษามือไทย (TSL-51) จำนวน 57 คำ และคลาสพักมือ/ไม่มีท่าทาง **`null_act`**
* **การจัดเก็บไฟล์:** บันทึกข้อมูลดิบในรูปแบบไฟล์อาเรย์ NumPy (`.npy`) ลงในโฟลเดอร์ `dataset/` แยกตามโฟลเดอร์คลาสหรือเซสชันการเก็บข้อมูล (`{LABEL}_{timestamp}`) เพื่อความเป็นระเบียบและง่ายต่อการดึงไปใช้เทรนโมเดล

### 2. การสร้างและฝึกสอนโมเดล (Model Training)
* **โครงสร้างโมเดล Transformer Encoder:** พัฒนาใน `Ai_model/train_model.py` ด้วย PyTorch โดยฉายพิกัดอินพุต 126 มิติเข้าสู่ `d_model = 128` ผ่าน `PositionalEncoding` และ `TransformerEncoder` 3 ชั้น (`nhead = 4`, `dim_feedforward = 256`, `GELU`, `Dropout = 0.3`) ตามด้วย `LayerNorm`, `Attention Pooling` และ Classifier MLP
* **การจัดการและจัดเตรียมข้อมูล:**
  * ปรับสเกลข้อมูลแบบ Per-Feature Standardization (`mean` / `std`) และบันทึกไว้ใน `models/scaler.pkl`
  * ใช้ `LabelEncoder` แปลงชื่อคลาสจากโฟลเดอร์ให้เป็นรหัสตัวเลข (และบันทึกไฟล์เป็น `models/label_encoder.pkl` สำหรับใช้ในขั้นตอนทำนายผล)
  * แบ่งชุดข้อมูลสำหรับฝึกสอน (Train Set) 80% และชุดข้อมูลสำหรับทดสอบ (Test Set) 20% แบบรักษาสัดส่วนคลาสเท่าเดิม (Stratified Split) พร้อมเพิ่ม Gaussian Noise Augmentation (`NOISE_STD = 0.005`) ระหว่างฝึก
* **กระบวนการฝึกสอนโมเดล:** ใช้ฟังก์ชันวัดความสูญเสีย `CrossEntropyLoss(label_smoothing=0.05)` ปรับแต่งน้ำหนักด้วย `AdamW` (`lr = 0.001`, `weight_decay = 1e-4`) ร่วมกับ `ReduceLROnPlateau` สูงสุด 80 รอบ (Epochs) พร้อม Early Stopping (`patience = 15`) และบันทึกน้ำหนักโมเดลที่ดีที่สุดไว้ในไฟล์ `models/action_model.pth`

### 3. การประเมินผลโมเดล (Model Evaluation)
* สคริปต์ `Ai_model/evaluate_model.py` ใช้ประเมินโมเดลใน `models/` กับชุดข้อมูลทดสอบ (ค่าเริ่มต้นแบ่ง Test 20% / Train 80%) เพื่อคำนวณค่า **Accuracy**, **Macro F1-Score**, **Weighted F1-Score**, **Micro F1-Score**, **Precision** และ **Recall** รายคลาส
* บันทึกผลลัพธ์ลงในโฟลเดอร์ `reports/` ได้แก่ `evaluation_report.txt`, `evaluation_report.json` และภาพตาราง `confusion_matrix.png`

### 4. การทำนายผลสดเรียลไทม์ (Real-time Inference)
* พัฒนาระบบทำนายผลใน `realtime_predict.py` โดยสะสมคิวข้อมูล (Queue Buffer) ขนาด **30 เฟรมล่าสุด** (`sequence_len = 30`) เพื่อป้อนเข้าสู่โมเดล
* **ระบบป้องกันความผิดพลาด (Noise Reduction & Voting System):**
  * **Hand Checking:** จะทำนายคลาสก็ต่อเมื่อพบพิกัดมือที่ไม่ใช่ศูนย์ หากไม่พบมือต่อเนื่อง **20 เฟรม** (`no_hand_reset = 20`) จะล้างคิวและบัฟเฟอร์การโหวตอัตโนมัติ
  * **Confidence Threshold:** จำกัดความมั่นใจในการทำนายขั้นต่ำไว้ที่ **70%** (`threshold = 0.70`)
  * **Voting Window Check:** ตรวจสอบความสม่ำเสมอจากหน้าต่างโหวต **10 เฟรมล่าสุด** (`vote_window = 10`) โดยต้องชนะอย่างน้อย **6 โหวต** (`confirm_votes = 6`) จึงจะยืนยันเป็นคำศัพท์ในประโยค (ข้ามคลาส `null_act` / `Blank` และเก็บประวัติประโยคล่าสุดไม่เกิน 7 คำ)
* **การแสดงผลข้อความภาษาไทย (Thai Text Display):** แปลงพิกเซลภาพเพื่อเขียนภาษาไทยลงบน OpenCV Frame โดยใช้ Pillow และฟอนต์ไทย (เช่น `tahoma.ttf`) เพื่อให้อ่านผลการทำนายบนหน้าจอ Desktop ได้ชัดเจน

---

## 🛠️ โครงสร้างของโปรเจกต์ (Project Directory Structure)

```text
├── models/                        # โฟลเดอร์เก็บไฟล์โมเดลที่พร้อมใช้งาน
│   ├── action_model.pth           # ไฟล์น้ำหนักโมเดล PyTorch
│   ├── label_encoder.pkl          # ตัวแปลงชื่อคลาสคำศัพท์
│   └── scaler.pkl                 # ตัวปรับสเกลพิกัด (Standard Scaler)
│
├── reports/                       # โฟลเดอร์เก็บผลประเมินประสิทธิภาพโมเดล
│   ├── confusion_matrix.png       # ภาพตาราง Confusion Matrix
│   ├── evaluation_report.json     # ผลประเมินรูปแบบ JSON
│   └── evaluation_report.txt      # สรุปผลการประเมินข้อความ
│
├── certs/                         # ใบรับรอง SSL/HTTPS สำหรับรันเซิร์ฟเวอร์โหมด --ssl
│   ├── cert.pem
│   └── key.pem
│
├── dataset/                       # ข้อมูลลำดับเฟรม .npy แยกตามคลาส/เซสชัน
│
├── Ai_model/                      # ชุดสคริปต์เก็บข้อมูล ฝึกสอน และประเมินโมเดล
│   ├── collect_data.py            # สคริปต์เปิดกล้องบันทึกชุดข้อมูล (.npy)
│   ├── convert_tsl51.py           # สคริปต์แปลงชุดข้อมูล TSL-51
│   ├── train_model.py             # สคริปต์ฝึกสอนโมเดล PyTorch และบันทึกผล
│   ├── evaluate_model.py          # สคริปต์ประเมินโมเดลและคำนวณ F1-Score
│   └── hand_landmarker.task       # โมเดล MediaPipe Hand Landmarker
│
├── static/                        # ไฟล์ Static ของ Web Application
│   ├── css/                       # style.css, admin.css
│   ├── js/                        # app.js, admin.js, capture.js
│   └── images/                    # church_bg.jpg
│
├── templates/                     # โฟลเดอร์เทมเพลต HTML (Jinja2)
│   ├── index.html                 # หน้าเว็บหลัก SignSubs Real-time Dashboard
│   ├── admin.html                 # หน้าจัดการระบบหลังบ้าน (Admin Backoffice)
│   └── admin_login.html           # หน้าเข้าสู่ระบบผู้ดูแล
│
├── app.py                         # เว็บเซิร์ฟเวอร์ Flask Backend + Auth + API
├── inference_engine.py            # ตัวเชื่อมระหว่างเว็บกับโมเดล AI
├── realtime_predict.py            # โมเดลและ logic ทำนายสัญลักษณ์มือแบบเรียลไทม์
├── setup_db.py                    # สคริปต์สร้างและอัปเดตฐานข้อมูล SQLite
├── signsubs.db                    # ฐานข้อมูล SQLite ของระบบ
├── Dockerfile                     # การตั้งค่า Container สำหรับ Deploy
├── .dockerignore                  # กำหนดไฟล์ที่ไม่ต้องคัดลอกเข้า Docker image
├── run_server.bat / .ps1          # สคริปต์เปิดใช้งานเซิร์ฟเวอร์บน Windows
├── requirements.txt               # รายการ Dependencies หลักของ Web Application
├── .gitignore                     # กำหนดไฟล์ที่ไม่ต้องติดตามใน Git
└── README.md                      # เอกสารอธิบายโปรเจกต์และคู่มือการใช้งาน (ไฟล์นี้)
```

---

## 💻 เทคโนโลยีที่เลือกใช้ (Tech Stack)

* **Language:** Python 3.10+ (Docker ใช้ `python:3.10-slim`; สคริปต์เก็บข้อมูล Tasks API รองรับ Python 3.12 / 3.14+)
* **Web & Backend:**
  * [Flask](https://flask.palletsprojects.com/) (Web Server & REST APIs)
  * [Gunicorn](https://gunicorn.org/) (WSGI Server สำหรับ Production/Docker)
  * [SQLite3](https://sqlite.org/) (ระบบจัดเก็บข้อมูลผู้ใช้ คำศัพท์ และประวัติการแปล)
  * [Cryptography](https://cryptography.io/) (การสร้าง Self-signed SSL Certificate สำหรับกล้องมือถือ)
* **Deep Learning & ML:**
  * [PyTorch](https://pytorch.org/) (สร้าง เทรน และประเมินผลโมเดล Transformer Encoder / Bi-LSTM)
  * [Scikit-Learn](https://scikit-learn.org/) (แบ่งชุดข้อมูล, `LabelEncoder` และคำนวณ Metrics)
  * [NumPy](https://numpy.org/) (จัดการข้อมูลอาร์เรย์พิกัด `.npy`)
  * `pandas`, `scipy`, `matplotlib`, `seaborn` (ใช้ในสคริปต์เตรียมข้อมูล เทรน และประเมินผลใน `Ai_model/`)
* **Computer Vision:**
  * [MediaPipe](https://google.github.io/mediapipe/) (Tasks `HandLandmarker` สำหรับเก็บข้อมูล และ MediaPipe Holistic บนเบราว์เซอร์)
  * [OpenCV Python](https://opencv.org/) (การจัดการฟีดกล้องและแสดงผลวิดีโอ)
* **Visualization & Formatting:**
  * [Pillow / PIL](https://python-pillow.org/) (ช่วยประมวลผลฟอนต์ภาษาไทยสำหรับแสดงผลบนกล้อง)

---

## 🚀 ขั้นตอนการเริ่มใช้งาน (Usage Instructions)

### 1. ติดตั้ง Dependencies ที่จำเป็น
ติดตั้งโมดูลหลักของเว็บแอปพลิเคชันผ่านไฟล์ `requirements.txt`:
```bash
pip install -r requirements.txt
```
> หมายเหตุ: หากต้องการรันสคริปต์แปลงข้อมูล เทรน หรือประเมินผลใน `Ai_model/` (`convert_tsl51.py`, `train_model.py`, `evaluate_model.py`) ให้ติดตั้งแพ็กเกจเสริมเพิ่มเติมตามที่สคริปต์ใช้งาน (`pandas`, `scipy`, `matplotlib`, `seaborn`)

### 2. การเก็บรวบรวมข้อมูลหรือแปลงชุดข้อมูล (Optional)
หากต้องการเก็บข้อมูลท่าทางเพิ่มเติมด้วยเว็บแคม ให้รันสคริปต์แล้วกรอกชื่อคลาส (`LABEL`) ที่ต้องการใน Terminal เมื่อระบบถาม (ข้อมูลจะถูกบันทึกลงใน `dataset/{LABEL}_{timestamp}/`):
```bash
python Ai_model/collect_data.py
```
* **วิธีควบคุม:**
  * กด `S` เพื่อเริ่มโหมดเก็บข้อมูลแบบต่อเนื่อง (ระบบจะคอยจับเวลา พัก 1.5 วินาที แล้วเก็บข้อมูล 30 เฟรม วนจนครบ 100 ตัวอย่าง)
  * กด `S` อีกครั้งเพื่อหยุดบันทึกชั่วคราว
  * กด `Q` เพื่อออกจากโปรแกรมเก็บข้อมูล
* หรือกรณีแปลงชุดข้อมูลจาก TSL-51 CSV สามารถรัน:
  ```bash
  python Ai_model/convert_tsl51.py
  ```

### 3. การฝึกสอนโมเดล (Model Training)
หลังจากเตรียมโฟลเดอร์และไฟล์ข้อมูล `.npy` ในโฟลเดอร์ `dataset` เรียบร้อยแล้ว ให้รันเพื่อเริ่มฝึกสอนโมเดล:
```bash
python Ai_model/train_model.py
```
* ระบบจะทำการโหลดข้อมูลทั้งหมด, แสดงชื่อคำศัพท์ที่ตรวจพบ, เทรนโมเดล, แสดงความถูกต้อง (Accuracy) และบันทึกผลลัพธ์ลงเป็นไฟล์ `models/action_model.pth`, `models/label_encoder.pkl`, `models/scaler.pkl` (และรายงานใน `reports/`)

### 4. การประเมินผลโมเดล (Model Evaluation)
รันสคริปต์เพื่อประเมินประสิทธิภาพโมเดลกับชุดข้อมูลใน `dataset/` และสร้างรายงานสรุป:
```bash
python Ai_model/evaluate_model.py
```
* ผลลัพธ์จะถูกบันทึกใน `reports/` (`evaluation_report.txt`, `evaluation_report.json`, `confusion_matrix.png`) และสามารถปรับตำแหน่งข้อมูล/ผลลัพธ์ผ่าน `--data-dir` และ `--output-dir` ได้

### 5. การทดสอบรันระบบจดจำสัญลักษณ์มือสดผ่าน Desktop Window
เปิดกล้องเว็บแคมเพื่อเริ่มการทำนายสัญลักษณ์มือในทันที:
```bash
python realtime_predict.py
```
* **หมายเหตุ:** โหมดหน้าต่าง Desktop ใช้ MediaPipe `solutions.holistic` หากใช้ `mediapipe >= 0.10.35` (ซึ่งถอด `mp.solutions` ออกแล้ว) ต้องใช้เวอร์ชันที่ยังมี `solutions` (เช่น `mediapipe<0.10.30` บน Python 3.10–3.12) สำหรับโหมดกล้อง Desktop ส่วนเว็บเบราว์เซอร์ทำงานได้ตามปกติเพราะตรวจจับ skeleton ฝั่งเบราว์เซอร์
* **วิธีควบคุมหน้าต่างแสดงผล:**
  * ยกมือขึ้นมาหน้ากล้องและแสดงท่าทางตามที่เทรนไว้ ระบบจะทำนายคลาสพร้อมแสดงความมั่นใจ (Confidence %)
  * หากรักษาระดับความมั่นใจและการโหวตได้คงที่ คำศัพท์จะถูกเขียนสะสมไว้ด้านล่างเป็นประโยค
  * กด `Backspace` เพื่อลบคำศัพท์คำล่าสุดออกจากประโยค
  * กด `C` เพื่อล้างหน้าจอและข้อความประโยคใหม่ทั้งหมด
  * กด `Q` เพื่อปิดการทำงาน

### 6. การเปิดใช้งาน Web Application (SignSubs Web Dashboard)
รันเว็บเซิร์ฟเวอร์บนเครื่องด้วย HTTP:
```bash
python app.py
```
*(หรือรัน `run_server.bat` / `run_server.ps1` บน Windows)*
* เปิดเบราว์เซอร์แล้วเข้าไปที่ `http://localhost:5000` (สามารถกำหนดพอร์ตผ่านตัวแปรสภาพแวดล้อม `PORT` ได้; ใน `Dockerfile` ใช้พอร์ต `7860`)
* หากเปิดกล้องผ่านมือถือ ให้รัน `python app.py --ssl` แล้วใช้ HTTPS และ IP ที่แจ้งใน Terminal

#### การแปลจาก Skeleton บนหน้าเว็บ

* ใช้โหมดกล้องเบราว์เซอร์: MediaPipe Holistic ตรวจจับ Skeleton แล้วส่งพิกัดมือชุดเดียวกับที่วาดบนหน้าจอไปยัง `/api/predict_landmarks` ไม่ส่งภาพกล้องไปแปลในโหมดนี้
* อินพุตตรงกับ dataset: มือซ้าย 21 จุด แล้วมือขวา 21 จุด แต่ละจุดมี `x, y, z` รวม 126 ค่าต่อเฟรม โมเดลใช้ลำดับ 30 เฟรมและ scaler เดียวกับตอนฝึก
* สถานะเหนือกล้องแสดงจำนวนมือที่ตรวจพบและจำนวนเฟรมที่สะสม หากไม่เห็นมือหรือโหลดตัวตรวจจับไม่สำเร็จ จะแจ้งสาเหตุแทนการแสดงคำแปลจำลอง
* ต้องเชื่อมต่ออินเทอร์เน็ตเพื่อโหลดตัวตรวจจับจาก CDN แม้ backend จะรันบน localhost
* แสดงคำเมื่อผ่านเกณฑ์ความมั่นใจ และบันทึกประวัติเฉพาะคำที่ผ่านการยืนยันหลายเฟรม วางมือลงสักครู่ก่อนเริ่มท่าเดิมซ้ำ
* โมเดลปัจจุบันเรียนรู้เฉพาะพิกัดมือ ไม่ได้ใช้ข้อต่อร่างกายหรือสีหน้า แม้ภาพ Skeleton จะแสดงส่วนเหล่านั้นด้วย การเพิ่มอินพุตต้องฝึกโมเดลใหม่
* หลังแก้โค้ดให้รีสตาร์ตเซิร์ฟเวอร์และกด `Ctrl+F5` ในเบราว์เซอร์ การผ่าน sample จาก dataset ไม่ใช่หลักฐานความแม่นยำกับผู้ใช้จริง ต้องทดลองกับกล้องเพิ่มเติม
* บัญชีสาธิตเบื้องต้น: ผู้ใช้ `admin` / รหัสผ่าน `123456`
