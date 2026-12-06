# 🎨 แผนสเปกและสถาปัตยกรรมระบบ Flower2U Studio 3D (`แผน Studio 3D.md`)

> **สถานะเอกสาร:** Draft v1.3 (Monorepo Sub-project ที่ `D:\WebappDreame\Flower2U\studio3d\` — แยก `package.json`/Build อิสระ 100%, ใช้ Git Repo เดิม + Vercel โปรเจกต์เดิม + โดเมนเดิม `https://flower2youlukyee.vercel.app/studio-3d-app/`)
> **ที่ตั้ง Sub-project ใหม่:** `D:\WebappDreame\Flower2U\studio3d\` (แยกโค้ดและ dependencies ออกจาก Flower2U 100% แต่ใช้ Git เดียวกัน Push ครั้งเดียวขึ้นทั้งคู่, Backup ง่าย, Deploy ผ่าน Vercel โปรเจกต์เดิมโดยบิลด์ลง `dist/studio-3d-app/`, และใช้ Google Drive + Supabase ตัวเดียวกันแบบ Zero-Egress)

---

## 🎯 เป้าหมายหลัก (Primary Goal)

ทีมงานสามารถเปิด **Studio 3D** ได้จากทั้งคอมพิวเตอร์, iPad และมือถือ เพื่อนำรูป **PNG พื้นหลังใส** มาแปลงเป็นแผ่นโฟม/ฟิวเจอร์บอร์ด 3D มีความหนาจริง จัดวางผสมกับ **เค้กโฟม/เค้กเงินหลายชั้น**, **ดอกไม้ 3D ที่เปลี่ยนสีได้**, **พร็อพ/ขาตั้ง**, และ **ระบบไฟสตูดิโอ** ในฉากเดียวกันด้วยสเกลจริง (cm) พร้อมเปิดเส้นบอกขนาด (`กว้าง × สูง × ลึก` / `Ø × สูง`) เพื่อ **คำนวณราคาประเมิน** และ **เซฟภาพพรีวิว 3D (มุมเดี่ยวหรือ 4 มุมอัตโนมัติ)** ส่งให้ลูกค้าดูได้ทันที โดยงานที่จัดไว้บนคอม (เช่น งาน `0001`) สามารถเปิดดูและช่วยแก้ไขต่อบนมือถืออีกเครื่องได้ด้วยตำแหน่งและขนาดเดิมเป๊ะระดับมิลลิเมตร โดยไม่กินโควต้า Supabase Egress

---

## 1. ภาพรวมสถาปัตยกรรมระบบ (System Architecture)

### 1.1 แนวคิด "แยกแอป แต่เชื่อมศูนย์กลางเดียวกัน"
* **แยกเป็น Sub-project อิสระภายใน Repo เดิม (`D:\WebappDreame\Flower2U\studio3d\`):**
  * แยก `studio3d/package.json`, `studio3d/vite.config.js`, `studio3d/src/`, `studio3d/node_modules/` ออกจาก Flower2U 100% ทำให้ Flower2U ไม่ติด `three.js` หรือโมเดล `.glb` และยังคงเบา/เสถียรเหมือนเดิม (เพิ่ม `studio3d/**` ใน root `eslint.config.js` ignore เพื่อไม่ให้ lint กวนกัน)
  * **Git & Backup ง่ายที่สุด:** ไม่มี `.git` ซ้อน — ใช้คำสั่ง `git add` / `git commit` / `git push` เดิมที่ `Flower2U` ครั้งเดียวขึ้นทั้งหมด และเปิดแก้ทั้ง 2 ระบบใน Workspace เดียวได้เลย
  * **Deploy บน Vercel ตัวเดิมตัวเดียว (ไม่ต้องสร้าง Vercel ใหม่ / ไม่ต้องตั้ง DNS ใหม่):** บิลด์ Flower2U ลง `dist/` และบิลด์ `studio3d` (`base: '/studio-3d-app/'`) ลง `dist/studio-3d-app/` ภายใน Deploy เดียวกัน!
* **หน้าศูนย์รวม `สตูดิโอ 3D` ใน Flower2U (`Sidebar ด้านซ้าย` + `Bottom Nav ด้านล่าง`):** ไม่ใช่แค่ปุ่มลิงก์เปล่า ๆ แต่เป็น **หน้าตาราง/แกลเลอรีรายการงาน 3D (`Studio3DHub.jsx`)** ที่โชว์ **รูปภาพรวม 3D ของทุกงาน (Auto-Thumbnail)** พร้อมขนาดและราคาประเมิน:
  * กด **`＋ สร้างงาน 3D ใหม่`** → พาไปหน้าเว็บ Studio 3D → จัดเสร็จกด **บันทึก** → โผล่ในรายการของ Flower2U อัตโนมัติพร้อมรูปภาพรวม
  * กดที่ **แถวงานเดิม** → เปิด **Modal รายละเอียดงาน (`Studio3DDetailModal.jsx`)** แสดงรูปภาพรวม, รายชื่อชิ้นส่วนทั้งหมด (`กว้าง×สูง×ลึก` / `Ø×สูง`), และสรุปราคาแยกทีละชิ้น (โหลดไว `0ms` ไม่ต้องรอเปิดเอนจิน 3D!) พร้อมปุ่ม **`📋 ก๊อปสรุปส่ง LINE`**, **`📋 คัดลอกงาน (Duplicate)`**, และปุ่มหลัก **`🎨 เปิดแก้ไขใน Studio 3D`** (`?sceneId=...`) ที่มีปุ่ม **`← กลับ Flower2U`** ที่มุมบน
* **Zero-Egress Media Architecture:** แยกที่เก็บข้อมูลเป็น 3 ก้อนอย่างเด็ดขาด เพื่อใช้พื้นที่ Google Drive ที่ร้านสมัครไว้อยู่แล้วอย่างคุ้มค่า และให้ Supabase Egress ใกล้ศูนย์

```mermaid
flowchart LR
  subgraph F2U["Flower2U ERP (Sidebar ซ้าย & Bottom Nav ล่าง)"]
    HUB["หน้า สตูดิโอ 3D (ตาราง/การ์ด + รูปภาพรวม 3D)"]
    MODAL["Detail Modal (ชิ้นส่วน + ขนาด + ราคาแยกชิ้น + คัดลอกงาน)"]
    HUB -->|"กดแถวงานเดิม"| MODAL
  end

  subgraph APP["Studio 3D Web App (PC / iPad / Mobile PWA)"]
    UI["3D Viewport (Three.js + R3F v9) + ปุ่ม กลับ Flower2U"]
    PREP["Browser Image Worker (ย่อ max 2048px + คง PNG/WebP ใส + สกัดขอบไดคัท + Auto-Thumbnail)"]
    IDB["IndexedDB Local Cache (เก็บรูป PNG & สูตรฉาก 0ms)"]
  end

  subgraph CLOUD["Zero-Egress Cloud Layer"]
    SB["Supabase: studio3d_scenes (JSON 10-40 KB + summary_json 1-3 KB)"]
    GAS1["Apps Script #1: Upload เดิม (Flower2U Uploader)"]
    GAS2["Apps Script #2: Media Reader แยกเฉพาะกิจ (แปลงลิงก์ Drive -> PNG ใส CORS-Safe)"]
    GD["Google Drive: โฟลเดอร์ Studio 3D PNG & Thumbnails"]
    CDN["Static Web CDN (โมเดลดอกไม้ .glb + เท็กซ์เจอร์แบงค์)"]
  end

  HUB -->|"สร้างงานใหม่"| UI
  MODAL -->|"เปิดแก้ไขใน Studio 3D (?sceneId=...)"| UI
  HUB <-->|"ดึงเฉพาะ summary_json + thumbnail_id"| SB
  UI <--> IDB
  UI <-->|"บันทึก scene_json + summary_json"| SB
  UI --> PREP
  PREP -->|"อัปโหลด PNG ใส & ภาพปกอัตโนมัติ"| GAS1 --> GD
  IDB -.->|"โหลดเฉพาะไฟล์ที่ยังไม่มีในเครื่อง"| GAS2
  GAS2 -->|"อ่านไฟล์ส่งกลับ (แยกคิว/แยกบัญชี)"| GD
  CDN -->|"แคชถาวรในเบราว์เซอร์"| UI
```

---

## 2. วิเคราะห์เชิงลึก: การแยก Apps Script ชุดที่ 2 สำหรับดึง/แปลงลิงก์ Google Drive เป็น PNG หลังใส

> **คำถามสำคัญจากเจ้าของระบบ:** *"ถ้าแยก Apps Script สำหรับแปลงลิงก์ Google Drive มาเป็น PNG หลังใส แยกออกจากตัวอัปโหลดเดิม จะช่วยไม่ให้ติดคอขวดเวลาใช้งานพร้อมกันหลายเครื่องได้ไหม?"*

### 2.1 คำตอบตรงไปตรงมา + ข้อเท็จจริงเรื่องโควต้า Google Apps Script
**แนะนำให้แยกออกมาเป็น Apps Script ชุดที่ 2 แน่นอนครับ — ดีและปลอดภัยกว่ามาก** แต่มี **ข้อเท็จจริงทางเทคนิค 1 ข้อที่ต้องรู้ไว้** เพื่อไม่ให้พลาดติดคอขวดจริง:

1. **โควต้าจริงของ Google Apps Script (Verified Quotas):**
   * **Simultaneous Executions (รันพร้อมกัน):** จำกัดที่ **30 คำขอพร้อมกันต่อ 1 บัญชี Google (Per User)** (สำหรับ Web App ที่ตั้ง `Execute as: Me` คำขอจากทุกเครื่องจะวิ่งเข้าโควต้าบัญชีเจ้าของสคริปต์ทั้งหมด)
   * **Blob / DriveApp Limit:** อ่าน-เขียนไฟล์ได้สูงสุด **50 MB ต่อไฟล์**, Heap Memory ราว **~100 MB**
   * **Cold Start Latency:** ประมาณ **0.8–2.5 วินาที** ต่อการเรียกครั้งแรก
2. **ผลลัพธ์ของการแยก Apps Script ออกเป็น 2 ชุด:**
   * ✅ **แยกโค้ดและความเสี่ยง:** ไม่ต้องไปแก้ `appscript_drive_uploader.gs` เดิมที่หน้าบัญชี/สลิป/คลัง Flower2U ใช้งานอยู่ทุกวัน ลดความเสี่ยงทำระบบหลักล่ม 100%
   * ⚠️ **จุดสำคัญเรื่องบัญชี Deploy:** ถ้า Deploy ทั้ง 2 สคริปต์ด้วย **Gmail บัญชีเดียวกัน** โควต้า `30 concurrent` จะยังนับรวมกันในบัญชีนั้นอยู่ดี
   * 🚀 **วิธีปลดล็อกคอขวดให้ขาดจริง 100% (ใช้ร่วมกัน 4 ชั้น):**
     1. **ชั้นที่ 1 — แยก Gmail สำหรับ Deploy สคริปต์ชุดที่ 2:** ใช้ Gmail สำรองของร้านอีก 1 บัญชี แชร์สิทธิ์ **`Viewer` (ดูอย่างเดียว)** ให้โฟลเดอร์ `Studio 3D PNG` ใน Google Drive แล้ว Deploy `appscript_studio3d_media.gs` ด้วยบัญชีนั้น → ได้โควต้า `30 concurrent` แยกวงขาดจาก Flower2U 100% และปลอดภัยกว่าเพราะสคริปต์อ่านไม่มีสิทธิ์ลบไฟล์!
     2. **ชั้นที่ 2 — ห้ามแปลงรูปใน Apps Script (ทำบนเครื่องก่อนอัปโหลด):** Apps Script ไม่มี Canvas/WebGL และช้าเรื่องประมวลผลภาพ ดังนั้น **เบราว์เซอร์ของผู้ใช้อัปโหลดจะทำ 3 อย่างให้จบตั้งแต่ก่อนส่งขึ้น Drive:**
        * ย่อภาพส่วนเกินให้ด้านยาวสุดไม่เกิน `2048 px` (ชัดเหลือเฟือสำหรับฉาก 400 cm และเซฟรูป 4K)
        * บันทึกเป็น **WebP แบบมีพื้นหลังใส (Alpha)** หรือ **PNG หลังใส** (ขนาดลดจาก 4–8 MB เหลือเพียง **200–500 KB** เร็วขึ้น 8–10 เท่า!)
        * สกัดเส้นขอบไดคัท (`Contour Polygon`) บนเครื่องคนอัปโหลดแค่ครั้งเดียวแล้วฝังเป็นพิกัดจุด (~3 KB) ไว้ใน `Scene JSON` เลย เครื่องอื่นเปิดมาขึ้นทรง 3D ได้ทันที
     3. **ชั้นที่ 3 — IndexedDB Blob Cache (ลดการเรียก Apps Script ลง >90%):**
        * เครื่องที่เพิ่งอัปโหลดรูป → เก็บไฟล์ลง IndexedDB ทันที (`0` การเรียก Apps Script #2)
        * เครื่องพนักงานที่เปิดงาน `0001` → เช็ก IndexedDB ก่อน หากเคยโหลด `fileId` นั้นแล้ว = **0 ms ไม่ยิงเน็ตเลย**; หากยังไม่มี จะยิงเรียก Apps Script #2 **แบบจำกัดคิว (`max 3 concurrent/เครื่อง`) หรือส่ง Batch** แล้วเซฟลง IndexedDB ถาวร (LRU Cache สูงสุด 250 MB)
     4. **ชั้นที่ 4 — ทางเลือกอัปเกรดระดับ Enterprise (Optional ในอนาคต):**
        * หากอนาคตทีมขยายหลายสิบเครื่องพร้อมกัน แค่เสียบ **Cloudflare Worker CORS Proxy (ฟรี 100,000 req/วัน + Edge CDN Cache ทั่วโลก, 0ms cold start)** มาคั่นหน้า Google Drive แทน Apps Script #2 โดย **ไฟล์ทั้งหมดยังอยู่ใน Google Drive ของคุณเหมือนเดิม** และฝั่งเว็บเปลี่ยนแค่ `VITE_MEDIA_PROXY_URL` บรรทัดเดียว

### 2.2 สเปกโค้ดต้นแบบ `appscript_studio3d_media.gs` (สคริปต์ชุดที่ 2 แยกเฉพาะกิจ)
* **หน้าที่:** รับ `fileId` หรือ **ลิงก์ Google Drive ใด ๆ** (`drive.google.com/file/d/...`, `open?id=...`, `uc?id=...`, `lh3.googleusercontent.com/d/...`) → ตรวจสอบว่าไฟล์เป็นรูปภาพและขนาดปลอดภัย (≤ 10 MB) → ส่งกลับเป็น JSON `{ status, fileId, mimeType, fileName, base64 }` พร้อมใช้งานบน WebGL Canvas แบบไม่มีปัญหา CORS
* **รองรับ 2 โหมด:**
  * `action: "getAsset"` (ดึง 1 ไฟล์จาก `fileId` หรือ `url`)
  * `action: "getAssetsBatch"` (ดึงหลายไฟล์ที่ขาดในครั้งเดียว สูงสุด 4 ไฟล์/รอบ และจำกัด payload รวม ≤ 6 MB เพื่อไม่ชน Heap Limit)
* **ความปลอดภัย:** รองรับการตั้ง `ALLOWED_PARENT_FOLDER_ID` (ตรวจสอบว่าไฟล์อยู่ในโฟลเดอร์ `Studio 3D PNG` เท่านั้น ป้องกันคนนอกเอาสคริปต์ไปสแกนอ่านไฟล์อื่นใน Drive)

---

## 3. ระบบพิกัด 3D & ความแม่นยำข้ามเครื่อง (World Coordinates & Cross-Device Parity)

### 3.1 มาตรฐานหน่วยและแกนพิกัด (ตอบโจทย์เรื่อง "ไม่ย้าย ไม่กองรวมกันบนมือถือ")
* **หน่วยที่แสดงให้ผู้ใช้เห็นและกรอก:** **`เซนติเมตร (cm)`** (ความหนาแผ่นเป็น `mm`, มุมเป็น `องศา °`)
* **หน่วยภายใน Three.js:** **`1 unit = 1 meter` (`100 cm = 1.00 unit`)** — เพื่อให้แสงตกกระทบ (`decay`), เงา (`ContactShadows`), ระยะ `SpotLight`, และความลื่นของ `OrbitControls` ทำงานแม่นยำ ไม่มีปัญหา Z-fighting (แปลงค่าผ่าน helper เดียว `cmToM()` / `mToCm()`)
* **จุดอ้างอิงกลางห้อง (World Origin `0, 0, 0`):**
  * `X`: ซ้าย (`-`) / ขวา (`+`) — เช่น สแตนดี้ฝั่งซ้าย `x = -145 cm` จะอยู่ฝั่งซ้ายเสมอทั้งบนคอมและมือถือ
  * `Y`: ความสูงจากพื้น (`Y = 0` คือผิวพื้นสตูดิโอเสมอ)
  * `Z`: ลึกด้านหลัง (`-`) / พุ่งมาด้านหน้าหากล้อง (`+`) — ใช้จัดซ้อนเลเยอร์ฉากหลัง → คานค้ำ → คลื่นหน้า → สแตนดี้หน้า
* **ความนิ่งข้ามหน้าจอ:**
  * **Auto-Fit Camera on Load:** เมื่อเปิดงานบนมือถือแนวตั้ง (Aspect `9:16`) ระบบคำนวณ Bounding Box ของทั้งฉากแล้ว **ถอยระยะกล้องให้อัตโนมัติ** เพื่อให้เห็นครบตั้งแต่ซ้ายสุดถึงขวาสุดโดยที่พิกัดของทุกชิ้นไม่ขยับแม้แต่มิลลิเมตรเดียว
  * **Locked-Aspect Export Camera:** ตอนกด Export ภาพ ระบบสร้างกล้องชั่วคราวตามสัดส่วนที่เลือก (`16:9`, `4:3`, `1:1`, `9:16`) ทำให้กดเซฟรูปจากมือถือได้เฟรมและองค์ประกอบเหมือนกดเซฟจากคอม 100%

---

## 4. คลังวัตถุแบบอิสระ (Unified Modular Object Catalog)

ผู้ใช้เปิดห้องสตูดิโอมา **ไม่ถูกบังคับแยกโหมด** สามารถหยิบชิ้นส่วนทุกหมวดมาวางผสมกันในฉากเดียวได้ไม่จำกัด (เช่น ตั้ง Backdrop 400×240 cm ไว้ด้านหลัง + วางเค้กเงิน 7 ชั้นไว้ตรงกลาง + วางสแตนดี้ซ้าย-ขวา + จัดดอกไม้ 3D รอบฐาน + วางไฟพื้น):

| หมวด (Category) | รหัสชนิด (`type`) | สิ่งที่ทำได้ & พารามิเตอร์หลัก |
| :--- | :--- | :--- |
| **1. แผ่นไดคัทจาก PNG** | `png_board` | อัปโหลด PNG พื้นหลังใส → สกัดขอบ + เจาะรูทะลุตรงกลาง (เช่น ซุ้มโค้ง) → ดึงความหนา 3D (`3 / 5 / 10 / 15 / 20 / 50 mm`), เลือกวัสดุ (โฟม / ฟิวเจอร์บอร์ด / อะคริลิกใส-ขาว / ไม้), สีขอบข้าง, สีด้านหลัง, ขาตั้งด้านหลัง (`none` / `fold_stand` / `wood_easel` / `metal_frame` / `spacer_struts` / `cake_stick`), ไฟ LED เรืองแสงหลังแผ่น (`backlitLed`) **และรองรับสร้างเป็นแผ่นร่างเปล่า (`placeholder`) หน้างานแล้วกลับมากด "แทนที่ด้วย PNG จริง" บนคอมโดยตำแหน่ง/ขนาดเดิมอยู่ครบ** |
| **2. ตัวสร้างเค้กโฟม & เค้กเงิน** | `money_cake` | เพิ่ม/ลดชั้นได้อิสระ (1–12 ชั้น), แต่ละชั้นปรับ **`Ø เส้นผ่านศูนย์กลาง (cm) × สูง (cm)`** แยกกัน, เลือกผิวหุ้ม (`foam_solid` / `fabric` / **`banknote_rolled`** แบงค์ 20, 50, 100, 500, 1000 ม้วนเรียงรอบวงอัตโนมัติพร้อมคำนวณจำนวนใบและยอดเงิน), แต่งขอบ (`pearls` สายไข่มุก / `pearl_curtain` ม่านมุก / `foam_balls` เม็ดโฟม), ริบบิ้นคาดเอว, และ **กล่องอะคริลิกใสพร้อมฐาน + โบว์ครอบด้านนอก** |
| **3. โครงสร้างโฟม & รูปทรงพื้นฐาน** | `primitive` | พื้นพรม (`carpet` ปรับกว้าง×ลึก สี/ลายขอบทอง), แท่นวาง/โพเดียม (`box` / `cylinder`), ซุ้มโค้ง (`arch`), ผนังโค้ง (`wall_curve`), กล่องอะคริลิกเปล่า (`acrylic_box`) — ระบุ `W × H × D` หรือ `Ø × H` จริง |
| **4. ดอกไม้ & ใบไม้ 3D** | `floral` | แยก Material **กลีบดอก** ออกจาก **ก้าน/ใบ**, เลือกสีทีละดอกหรือใช้ **Theme Color Palette** เปลี่ยนสีทั้งกลุ่มใน 1 คลิก, วางได้ทั้งแบบดอกเดี่ยว / ช่อกอสำเร็จรูป (`corner_cluster`, `cascade_cluster`, `garland`) / แปรงแต้มบนผิวเค้กหรือฉาก (ใช้ `InstancedMesh` เพื่อวางได้หลายร้อยดอกลื่น 60fps); เฟส 2 ใช้ Procedural 3D ที่สร้างด้วยโค้ดก่อน และรองรับนำเข้าไฟล์ `.glb` สวย ๆ เพิ่มเข้าคลังได้ทันที |
| **5. ไฟจัดฉากสตูดิโอ** | `light` | สปอตไลต์ด้านบนพร้อมลำแสงฟุ้ง (`overhead_spot`), ไฟดวงกลมวางพื้นส่องขึ้น (`floor_uplight` แบบรูปตัวอย่าง 3–6), ไฟเสริม (`point_glow`) ปรับสีไฟ (Warm 3000K / Neutral / Custom), ความสว่าง, มุมส่อง, เป้าหมายได้ + Preset ห้อง (สตูดิโอมืด / ห้องจัดงานสว่าง / พื้นขาวทำสเปก) |
| **6. พร็อพ & ตัวเทียบสเกล** | `prop` | **หุ่นคนจำลองปรับความสูง 150–185 cm** (เปิด/ปิดได้ ไว้เทียบสเกลให้ลูกค้าเห็นภาพ), ขาตั้งไม้วางรูป A2 (`wood_easel`), ขาตั้งป้ายโครงเหล็ก (`metal_sign_stand`) และออกแบบแบบ Plugin Registry ให้เพิ่มพร็อพใหม่ (เช่น ซุ้มลูกโป่ง, โต๊ะลงทะเบียน, ป้ายไฟนีออน) ได้เรื่อย ๆ |

---

## 5. โครงสร้างข้อมูล `Scene JSON v1` (เบาเพียง 10–40 KB ต่อโปรเจกต์)

```json
{
  "schemaVersion": 1,
  "meta": {
    "sceneCode": "0001",
    "title": "Backdrop + Money Cake งานวันเกิดคุณเงิน",
    "linkedProjectId": null,
    "unit": "cm",
    "updatedAt": "2026-12-05T01:45:00+07:00"
  },
  "environment": {
    "preset": "dark_studio",
    "backgroundColor": "#141215",
    "ambientIntensity": 0.35,
    "showGrid": true,
    "showDimensions": true,
    "showHumanRef": false,
    "humanHeightCm": 168
  },
  "colorPalette": ["#580F1B", "#821A27", "#F5D7C0", "#C99B68"],
  "objects": [
    {
      "id": "obj_backdrop_main",
      "type": "png_board",
      "name": "ฉากหลังหลัก",
      "visible": true,
      "locked": false,
      "positionCm": [0, 0, -55],
      "rotationDeg": [0, 0, 0],
      "props": {
        "widthCm": 400,
        "heightCm": 240,
        "thicknessMm": 10,
        "materialType": "foam",
        "edgeColor": "#f5e6d3",
        "backColor": "#1d1717",
        "standType": "spacer_struts",
        "backlitLed": { "enabled": true, "color": "#ffbf80", "intensity": 1.4 },
        "isPlaceholder": false,
        "asset": {
          "driveFileId": "1AbCdEfGhIjKlMnOpQrStUvWxYz",
          "mimeType": "image/webp",
          "sha256": "9f86d081...",
          "pixelWidth": 2048,
          "pixelHeight": 1229,
          "contourPolygons": [[[0.0, 0.0], [1.0, 0.0], [1.0, 0.72], [0.5, 1.0], [0.0, 0.72]]],
          "holePolygons": []
        }
      },
      "costTag": { "materialGroup": "foam_10mm", "unitPrice": 450 }
    },
    {
      "id": "obj_cake_01",
      "type": "money_cake",
      "name": "เค้กเงิน 3 ชั้น",
      "visible": true,
      "locked": false,
      "positionCm": [110, 0, 35],
      "rotationDeg": [0, 0, 0],
      "props": {
        "tiers": [
          { "diameterCm": 40, "heightCm": 16, "wrapType": "banknote_rolled", "banknoteDenom": 100, "trimTop": "pearls", "ribbonColor": "#f4c2c2" },
          { "diameterCm": 30, "heightCm": 16, "wrapType": "banknote_rolled", "banknoteDenom": 100, "trimTop": "pearls", "ribbonColor": "#f4c2c2" },
          { "diameterCm": 20, "heightCm": 16, "wrapType": "banknote_rolled", "banknoteDenom": 100, "trimTop": "none", "ribbonColor": "#f4c2c2" }
        ],
        "acrylicBox": { "enabled": true, "paddingCm": 6, "heightExtraCm": 18, "baseColor": "#ffffff", "bowColor": "#f5d0fe" }
      }
    }
  ]
}
```

---

## 6. โครงสร้างฐานข้อมูล Supabase + IndexedDB + การเชื่อมกับ Flower2U

### 6.1 ฝั่ง Supabase (1 ตารางใหม่ — Zero-Egress)
สร้างสคริปต์ SQL `database_scripts/add_studio3d_scenes.sql`:
* **ตาราง `public.studio3d_scenes`:**
  * `id` (`UUID`, PK, `gen_random_uuid()`)
  * `scene_code` (`TEXT`, UNIQUE — รหัสงานเช่น `0001`, `3D-2612-001` ค้นหาไว)
  * `title` (`TEXT`, NOT NULL)
  * `project_id` (`UUID`, NULLABLE — อ้างอิง `public.projects(id)` เมื่อผูกกับโปรเจกต์ใน Flower2U)
  * `scene_json` (`JSONB`, NOT NULL — เก็บเฉพาะสูตรฉาก 10–40 KB **ห้ามเก็บ Base64 รูปเด็ดขาด**)
  * `summary_json` (`JSONB` — โครงสร้างสรุปขนาดเบา ~1–3 KB สำหรับแสดงในหน้าตาราง **และใน Detail Modal โดยไม่ต้องโหลด `scene_json` หรือเปิด 3D WebGL** ประกอบด้วย: `overallDimCm: { w, h, d }`, `tags: ['Backdrop', 'เค้กเงิน']`, `items: [{ name, type, materialLabel, dimLabel, areaSqm, qty, banknoteDenom, banknoteCount, banknoteAmount, estPrice }]`, `totals: { productionTotal, banknoteTotal, grandTotal, totalFoamSqm, totalFloralCount, totalLightCount }`)
  * `thumbnail_drive_id` (`TEXT` — ID ภาพหน้าปกภาพรวม 3D มุมเฉียง ~60–100 KB ที่ระบบแอบถ่ายอัปโหลดขึ้น Google Drive ให้อัตโนมัติทุกครั้งที่กด **บันทึก** ใน Studio 3D)
  * `asset_drive_ids` (`TEXT[]` — รายชื่อ `driveFileId` ของรูป PNG ทั้งหมดที่ฉากนี้ใช้อยู่ เอาไว้ทำ **Safe Asset Reference Check** ตอนลบงานที่คัดลอก)
  * `version` (`INTEGER`, DEFAULT `1` — Optimistic Concurrency กัน 2 เครื่องเซฟทับกันโดยไม่รู้ตัว)
  * `created_by` / `updated_by` (`TEXT`), `created_at` / `updated_at` (`TIMESTAMPTZ`)
* **กลไกประหยัด Egress & คัดลอกงานปลอดภัย (Duplicate + Safe Asset Delete):**
  * หน้ารายการงาน และ Detail Modal ใน Flower2U ดึงเฉพาะคอลัมน์เบา (`id, scene_code, title, project_id, summary_json, thumbnail_drive_id, updated_by, updated_at, version`) — ไม่ดึง `scene_json` จนกว่าจะกดปุ่ม **"เปิดใน Studio 3D"**
  * **คัดลอกงาน 1 คลิก (`duplicateScene`):** ก๊อป `scene_json` + `summary_json` + `asset_drive_ids` ไปสร้างแถวใหม่พร้อมรหัสใหม่ (เช่น `0001` → `0002`) โดย **ไม่ต้องอัปโหลดรูป PNG ซ้ำเข้า Drive** จากนั้นเปิดไปเปลี่ยนแค่สีดอกไม้, ขนาด, หรือแบงค์ `20 → 1,000` ได้ทันที
  * **Safe Asset Reference Check ตอนลบงาน:** ก่อนลบไฟล์ PNG ใน Google Drive ระบบจะเช็กใน `studio3d_scenes.asset_drive_ids` ก่อนเสมอว่ายังมีงานอื่นใช้อยู่ไหม — หากยังมีต้นฉบับหรือสำเนาอื่นอ้างอิงอยู่ **ห้ามลบไฟล์บน Drive เด็ดขาด** (ลบเฉพาะไฟล์ที่ไม่มีฉากใดใช้งานแล้วเท่านั้น)
  * ก่อนโหลด `scene_json` ใน Studio 3D เช็ก `version` เทียบกับ IndexedDB ในเครื่องก่อน ถ้าตรงกัน = **โหลดจากเครื่อง 0 KB Egress**

### 6.2 ฝั่งเครื่องผู้ใช้ IndexedDB (`Dexie`) ใน Studio 3D
```javascript
db.version(1).stores({
  scenes: 'id, sceneCode, projectId, updatedAt, syncStatus',
  media_blobs: 'driveFileId, sha256, mimeType, byteSize, lastUsedAt',
  pricing_presets: 'key, category, updatedAt'
});
```

### 6.3 หน้าศูนย์รวม `สตูดิโอ 3D` ใน Flower2U (Sidebar ซ้าย + Bottom Nav ล่าง + Detail Modal)
* **`src/Studio3DHub.jsx` (หน้าใหม่ใน Flower2U — โหลดแบบ `React.lazy` เบาไม่กระทบ Boot JS):**
  * แสดงรายการงาน 3D ทั้งหมดจาก `studio3d_scenes` สไตล์เดียวกับตารางงานของ Flower2U สลับมุมมองได้ทั้ง **ตารางงาน (Table View)** และ **การ์ดแกลเลอรี (Gallery Cards)**
  * ค้นหาได้จากรหัสงาน (`0001`), ชื่องาน, ประเภทงาน (`Backdrop`, `เค้กเงิน`, `ของขวัญ`), หรือโปรเจกต์ที่ผูกไว้
  * แสดง **รูปภาพรวม 3D (Thumbnail)** ในทุกแถว/การ์ด (กดที่รูปเพื่อขยายเต็มจอผ่าน `<ImageViewer />` ได้ทันที) คู่กับขนาดรวม, แท็กวัสดุ, ยอดประเมินราคา และวันที่แก้ไขล่าสุด
  * ปุ่ม **`＋ สร้างงาน 3D ใหม่`** → เปิด Studio 3D Editor หน้าสร้างใหม่ (`?action=new&returnUrl=...`) พอบันทึกแล้วเด้งกลับมาโชว์ในรายการ Flower2U อัตโนมัติ
* **`src/components/modals/Studio3DDetailModal.jsx` (Modal รายละเอียดงาน — กดที่แถวงานเดิมแล้วเปิดหน้านี้ก่อนทุกครั้ง!):**
  * **มาตรฐาน Modal เดียวกับทั้งระบบ Flower2U:** `rounded-2xl sm:rounded-3xl`, `max-h-[90dvh] flex flex-col overflow-hidden`, Pinned Footer ปุ่มทุกตัวสูงเท่ากันเป๊ะ `h-11` (`44px`)
  * **เนื้อหาใน Modal (โหลดไว 0ms จาก `summary_json`):**
    1. **รูปภาพรวมงาน 3D** + รหัสงาน, ชื่องาน, ลิงก์โปรเจกต์ที่ผูก, วันที่/คนแก้ไขล่าสุด
    2. **ตารางรายละเอียดชิ้นส่วนทีละชิ้น:** แสดงครบทุกชิ้นในฉาก เช่น ฉากหลัง (`400×240 cm`, โฟม 10mm, `9.60 ตร.ม.`), สแตนดี้ (`100×190 cm`), เค้กเงิน (`Ø40/30/20 × 48 cm`, แบงค์ 100 จำนวน 96 ใบ), ดอกไม้ 3D, พื้นพรม, ไฟจัดฉาก พร้อมราคาประเมินแยกทีละชิ้น
    3. **แถบสรุปยอดชัดเจน (ไม่ปนกันตามกฎ Flower2U):** แยก **ยอดเงินธนบัตรในเค้กเงิน** ออกจาก **ยอดประเมินค่าชิ้นงาน/ค่าจัดทำรวม** พร้อมปุ่ม **`📋 ก๊อปสรุปขนาด & ราคาส่ง LINE`**
  * **Pinned Footer ปุ่มกด:**
    * ซ้าย: **`🗑️ ลบ`** (คุมสิทธิ์ Role) + **`📋 คัดลอกงาน`** (สร้างสำเนาใหม่แล้วเลือกเปิดแก้สี/แบงค์ทันที)
    * ขวา: **`ปิด`** + **`🎨 เปิดแก้ไขใน Studio 3D`** (พาไปเว็บ Studio 3D ที่งานนั้นตรง ๆ `?sceneId=<id>&returnUrl=<flower2u_url>` พร้อมปุ่ม **`← กลับ Flower2U`** ที่มุมซ้ายบนของเว็บ Studio 3D)
* **ใช้โดเมนเดิม & Vercel โปรเจกต์เดิม (ไม่ต้องตั้ง DNS ใหม่ / ไม่ต้องสร้าง Vercel ที่ 2!):**
  * **หน้าตารางงาน 3D ใน Flower2U:** `https://flower2youlukyee.vercel.app/studio3d`
  * **ตัว Studio 3D Editor (Sub-project แยก Build อิสระ):** ตั้ง `base: '/studio-3d-app/'` และ `build.outDir: '../dist/studio-3d-app'` (`emptyOutDir: true`) ใน `studio3d/vite.config.js`
  * **Vercel Build & Rewrites (`Flower2U/vercel.json`):** ตั้ง `rewrites` ให้ `/studio-3d-app` และ `/studio-3d-app/(.*)` → `/studio-3d-app/index.html` (วางก่อน `/(.*)` → `/index.html`; Vercel มี filesystem precedence เสิร์ฟไฟล์ static JS/CSS/GLB ก่อนเสมอ!) พร้อมเพิ่ม build step ใน root สำหรับบิลด์ `studio3d` ต่อจาก Flower2U และตั้ง dev proxy `/studio-3d-app` → `localhost:5175` ใน `Flower2U/vite.config.js` เฉพาะตอนพัฒนาในเครื่อง
  * **ผลลัพธ์ (Same-Origin Bonus):**
    1. ใช้ **Git เดียว + Vercel เดียว + โดเมนเดียว** (`https://flower2youlukyee.vercel.app/studio-3d-app/?sceneId=...`) Push ครั้งเดียวอัปเดตทั้ง 2 ระบบ
    2. **กดปุ่ม Back ของเบราว์เซอร์/มือถือ** หรือปุ่ม **`← กลับ Flower2U`** กลับมาที่ `https://flower2youlukyee.vercel.app/studio3d` ได้ทันที
    3. **ไม่ต้องล็อกอินซ้ำ:** อยู่ Origin เดียวกันจึงแชร์ `Supabase Auth Session` + `localStorage` กับ Flower2U อัตโนมัติ!
* **จุดเชื่อมต่อใน `src/App.jsx` (`L246-260`, `L263-317`, `L6713`, `L7361-7375`) & `src/Settings.jsx` (`L175-250`) & `vercel.json`:**
  * เพิ่มเมนู `Studio3D` (`icon: Box`, `label: 'สตูดิโอ 3D'`, `shortLabel: 'สตูดิโอ 3D'`) ลงทั้ง **Desktop Sidebar ด้านซ้าย** และ **Mobile Bottom Nav ด้านล่าง**
  * เพิ่มสิทธิ์ `'Studio3D'` ใน `DEFAULT_PERMISSION_MATRIX` / `SYSTEM_MODULES`, เพิ่ม `{ value: 'studio3d', label: 'รูป PNG & พรีวิว สตูดิโอ 3D' }` ใน `DRIVE_FOLDER_TYPES`, และช่องตั้งค่า `Studio 3D App URL` + `Studio 3D Media Reader Script URL`
  * ใน Modal โปรเจกต์งาน (`App.jsx`) เพิ่มปุ่มลัด **"ดู/สร้างแบบ 3D ของงานนี้"** เชื่อมเข้า `Studio3DHub` / `Studio3DDetailModal` ทันที

---

## 7. ระบบควบคุมหลายอุปกรณ์ (PC / iPad / Mobile) & การ Export ภาพ

### 7.1 การออกแบบควบคุมให้ถนัดทุกหน้าจอ
| อุปกรณ์ | เลย์เอาต์หน้าจอ | การควบคุมกล้อง & ชิ้นงาน |
| :--- | :--- | :--- |
| **คอมพิวเตอร์ / iPad แนวนอน** | จอ 3D ตรงกลางเต็มพื้นที่, แถบซ้าย = คลังของ + รายการเลเยอร์, แถบขวา = ปรับขนาด (cm)/สี/ไฟ/ราคา | เมาส์ซ้ายหมุน, ขวาแพน, ล้อเลื่อนซูม + คีย์ลัด (`G` ย้าย, `R` หมุน, `D` ทำซ้ำ, `Del` ลบ, `Ctrl+Z/Y` ย้อนกลับ-ทำซ้ำ) |
| **มือถือ / แท็บเล็ตแนวตั้ง** | จอ 3D เต็มจอ 90%, แถบโหมดด้านบนกะทัดรัด (`หมุนดู` / `เลื่อนของ` / `หมุนของ`), ลิ้นชักพับด้านล่าง (Bottom Sheet) สำหรับเพิ่มของและปรับขนาด | 1 นิ้วหมุนกล้อง, 2 นิ้วซูม/แพน; แตะชิ้นงานเพื่อเลือก → มีปุ่มล็อกแกนพื้น (`ล็อกไม่ให้ลอยจากพื้น`) + **Smart Snap & Stack** ดูดติดพื้น/ซ้อนบนก้อนเค้ก/แปะติดผิวฉากอัตโนมัติ |

### 7.2 ระบบ Export ภาพ & สรุปราคาส่งลูกค้า
1. **ถ่ายมุมเดี่ยวความละเอียดสูง (`2K / 4K`):** เลือกสัดส่วน `16:9` / `4:3` / `1:1` / `9:16`, เปิด/ปิดเส้นบอกขนาด (`W × H × D` และ `Ø × H`), เปิด/ปิดหุ่นคนเทียบความสูง, ดาวน์โหลดเป็น PNG/JPG หรือกด Share เข้า LINE บนมือถือผ่าน Web Share API
2. **ถ่าย 4 มุมอัตโนมัติ (4-View Showcase เหมือนรูปตัวอย่าง 3–6):** กดปุ่มเดียว ระบบขยับกล้องถ่ายครบ 4 มุมอัตโนมัติ (**หน้าตรง + เฉียงซ้าย + เฉียงขวา + มุมบน**) เลือกโหลดแยก 4 ไฟล์ หรือ **รวมเป็นแผ่นนำเสนอ 1 ใบ (Presentation Spec Sheet)** พร้อมตารางขนาดแต่ละชิ้นและโค้ดสีธีม
3. **ตารางสรุปวัสดุ & คิดราคาอัตโนมัติ (Live BOM & Pricing):**
   * คำนวณพื้นที่แผ่นโฟม/ฟิวเจอร์บอร์ด (ตร.ม.) แยกรายชิ้น + รวมทั้งหมด
   * คำนวณพื้นที่พรม (ตร.ม.)
   * คำนวณเค้กเงิน: จำนวนชั้น, ขนาด `Ø × H`, ประมาณการจำนวนใบธนบัตร (`Math.floor((π × Ø) / ขนาดม้วน)`) + ยอดเงินรวม
   * สรุปจำนวนช่อดอกไม้ + จำนวนดวงไฟ → คูณเรทราคาต่อหน่วยของร้าน ออกเป็นยอดประเมินเบื้องต้น + ปุ่ม **"ก๊อปสรุปขนาด & ราคาส่ง LINE"**

---

## 8. Phase 0: Documentation Discovery — Verified Stack, Allowed APIs & Anti-Pattern Guards

> **How this serves the primary goal:** ล็อกเวอร์ชันไลบรารีที่เข้ากันได้จริงกับ React 19 และขีดจำกัดของ Google Apps Script/WebGL ตั้งแต่วันแรก เพื่อไม่ให้เกิดปัญหา crash ระหว่างสร้างหรือคอขวดตอนใช้งานจริง

### 8.1 Verified Tech Stack (รองรับ React 19 เต็มตัว)
| แพ็กเกจ | เวอร์ชันที่อนุญาต (Verified) | บทบาทหลัก |
| :--- | :--- | :--- |
| `react`, `react-dom` | `^19.0.0` | UI Framework (ตรงกับ Flower2U) |
| `vite`, `tailwindcss` | `vite ^7`, `tailwindcss ^4` | Build Tool & Styling (ตรงกับ Flower2U) |
| `three` | `^0.170.0` | Core WebGL 3D Engine (`ExtrudeGeometry`, `Shape`, `Path`, `InstancedMesh`, `CanvasTexture`) |
| `@react-three/fiber` | **`^9.0.0`** *(ห้ามใช้ v8 บน React 19!)* | React Renderer สำหรับ Three.js (`<Canvas>`, `useThree`, `useFrame`) |
| `@react-three/drei` | **`^10.0.0`** | `<OrbitControls makeDefault />`, `<TransformControls />`, `<ContactShadows />`, `<SpotLight />`, `<Environment />`, `<Html />`, `<Line />`, `useGLTF` |
| `@react-three/postprocessing` | **`^3.0.0`** *(ห้ามใช้ v2 บน R3F v9!)* | `<EffectComposer>`, `<Bloom />` (สำหรับไฟ LED หลังแผ่น & สปอตไลต์นุ่ม) |
| `zustand` | `^5.0.0` | State Management ของ Scene Objects + Undo/Redo History (เร็ว 0 lag ตอนลาก 3D) |
| `dexie` | `^4.4.0` | IndexedDB Cache สำหรับรูป PNG/WebP และแบบร่างออฟไลน์ |
| `@supabase/supabase-js` | `^2.x` | ซิงก์ `studio3d_scenes` JSON ขนาดเล็กข้ามอุปกรณ์ |
| `lucide-react` | `^0.5x` | ไอคอน UI ชุดเดียวกับ Flower2U |

### 8.2 Allowed Core APIs (อ้างอิงจากเอกสารจริง)
* **Three.js Geometry & PNG Extrusion:** `THREE.Shape`, `THREE.Path` (สำหรับ `shape.holes` เจาะรูซุ้มโค้ง), `THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled, bevelThickness, bevelSize })`, UV normalization (map X/Y พิกัดขอบตรงกับสัดส่วนรูป PNG), `THREE.CanvasTexture` / `THREE.TextureLoader`, `THREE.InstancedMesh`
* **Drei Controls & Staging:** `<OrbitControls makeDefault enableDamping />` คู่กับ `<TransformControls object={ref} mode={mode} />` (เมื่อประกาศ `makeDefault` บน `OrbitControls`, `TransformControls` จะหยุดการหมุนกล้องอัตโนมัติขณะลากแกน), `<ContactShadows />`, `<SpotLight />`
* **Browser Image & Export APIs:** `OffscreenCanvas` / `HTMLCanvasElement` + `getImageData()` (Marching Squares Contour Tracing + Douglas-Peucker Simplification), `gl.domElement.toDataURL('image/png')` (ตั้ง `gl={{ preserveDrawingBuffer: true, antialias: true }}`), `navigator.share` (Mobile Share)
* **Google Apps Script APIs:** `DriveApp.getFileById(id)`, `file.getBlob().getBytes()`, `Utilities.base64Encode(bytes)`, `ContentService.createTextOutput(...).setMimeType(ContentService.MimeType.JSON)`

### 8.3 Anti-Pattern Guards (ข้อห้ามเด็ดขาดตลอดทั้งโปรเจกต์)
1. **ห้ามเก็บ Base64 รูปภาพลง Supabase เด็ดขาด** — รูปต้องขึ้น Google Drive เท่านั้น (เก็บเฉพาะ `driveFileId` และ `contourPolygons` ใน JSON)
2. **ห้ามโหลด `drive.google.com/uc?export=view` ตรงเข้า WebGL Texture** — จะโดน CORS Tainted Canvas พังตอน Export รูปและสกัดขอบ ต้องผ่าน `IndexedDB → Apps Script #2 (หรือ Cloudflare Worker)` เสมอ
3. **ห้ามแปลง/ย่อรูปใน Apps Script** — ต้องย่อขนาด (max `2048px`), รักษา Alpha channel, และสกัดขอบไดคัทบนเบราว์เซอร์ก่อนอัปโหลดทุกครั้ง
4. **ห้ามใช้ `@react-three/fiber` v8 หรือ `@react-three/postprocessing` v2 บน React 19** — จะเกิด reconciler crash (`__r3f`)
5. **ห้ามปล่อย Memory Leak ใน WebGL** — ทุกครั้งที่ลบหรือเปลี่ยนรูป/เรขาคณิตต้องเรียก `.dispose()` บน `BufferGeometry`, `Material`, และ `Texture` เพื่อไม่ให้ Safari บน iPhone/iPad เด้งปิดหน้าเว็บ
6. **ห้ามใช้ Native Browser Dialogs (`alert`, `confirm`, `prompt`) และห้ามแสดงข้อความเทคนิค/SQL ใน UI** — ใช้ Custom Modal/Toast สไตล์เดียวกับ Flower2U ตามกฎโปรเจกต์

---

## 9. แผนการพัฒนาแบบแบ่งเฟส (6 Phases)

### Phase 1: ขึ้นโครงโปรเจกต์ `Studio3D` + Core 3D Viewport + PNG-to-3D Die-Cut Engine
> **How this serves the primary goal:** ทำให้ผู้ใช้เปิดหน้า 3D บนคอม/มือถือ อัปโหลดรูป PNG พื้นหลังใสแล้วเห็นเป็นแผ่นโฟม/ฟิวเจอร์บอร์ด 3D มีความหนาจริง หมุนดูและจัดวางได้ทันที

* **สิ่งที่ต้องสร้าง:**
  * สร้าง Sub-project ที่ `D:\WebappDreame\Flower2U\studio3d\` (React 19 + Vite 7 + Tailwind v4 + R3F v9 + Drei v10 + Zustand v5, `base: '/studio-3d-app/'`, `outDir: '../dist/studio-3d-app'`, ไม่มี `.git` ซ้อน) และเพิ่ม `studio3d/**` ใน root `eslint.config.js` ignores
  * `src/store/useSceneStore.js`: เก็บ Scene Objects (หน่วย cm), Selection, Undo/Redo stack (30 ขั้น), Active Mode (`orbit` / `translate` / `rotate`)
  * `src/engine/pngContourTracer.js`: อ่าน Alpha channel ของ PNG/WebP ด้วย Marching Squares + Douglas-Peucker (รองรับรูเจาะตรงกลาง `holes`) + สร้าง `THREE.ExtrudeGeometry` พร้อม UV mapping หน้า-ขอบ-หลัง ที่ถูกต้อง
  * `src/components/scene/PngBoardMesh.jsx`: เรนเดอร์แผ่นโฟม/ฟิวเจอร์บอร์ด/อะคริลิก, ขอบหนา, ขาตั้งด้านหลัง (`fold_stand` / `wood_easel` / `spacer_struts` / `cake_stick`), ไฟ LED หลังแผ่น, และโหมด Placeholder แผ่นเปล่า + ปุ่ม **"แทนที่ด้วย PNG จริง"**
  * `src/components/scene/StudioEnvironment.jsx`: ห้องสตูดิโอ 3 โหมด (สตูดิโอมืด / ห้องสว่าง / พื้นขาว), พื้นกริดหน่วย cm, สปอตไลต์บน, ไฟพื้น `floor_uplight`, `ContactShadows`, และหุ่นคนเทียบความสูง (`HumanReferenceMesh`)
  * `src/components/scene/PrimitiveMesh.jsx`: พรม, แท่นวาง, ทรงกระบอก, ซุ้มโค้ง
* **Verification Checklist:**
  * อัปโหลด PNG รูปสแตนดี้ + รูปซุ้มโค้งเจาะรูตรงกลาง → ขึ้นแผ่น 3D หนา 10mm ขอบขาวและเห็นรูทะลุตรงกลางชัดเจน
  * ปรับขนาด `400 × 240 cm` → วัดในสเกล 3D เทียบหุ่นคน `170 cm` ได้สัดส่วนถูกต้อง
  * ลากย้าย/หมุน/Undo-Redo ทำงานลื่น ไม่มี WebGL warning และ `npm run build` ผ่าน 0 errors

---

### Phase 2: ตัวสร้างเค้กโฟม/เค้กเงิน (`Money Cake Builder`) & คลังดอกไม้ 3D เปลี่ยนสีได้
> **How this serves the primary goal:** ทำให้จัดวางเค้กเงินหลายชั้นและดอกไม้ 3D โทนสีตามธีมผสมร่วมกับฉาก Backdrop ในฉากเดียวกันได้เร็วเหมือนตัวอย่างทั้ง 8 รูป

* **สิ่งที่ต้องสร้าง:**
  * `src/components/scene/MoneyCakeMesh.jsx`: สร้างเค้ก 1–12 ชั้นระบุ `Ø × H` แยกชั้น, เจนเท็กซ์เจอร์/ม้วนธนบัตรรอบวง (`20/50/100/500/1000` บาท) พร้อมสูตรคำนวณจำนวนใบและยอดเงิน, สายไข่มุก/ม่านมุก/เม็ดโฟม, ริบบิ้นคาดเอว, และกล่องอะคริลิกใสพร้อมฐาน+โบว์
  * `src/engine/floralProcedural.js` + `src/components/scene/FloralClusterMesh.jsx`: โมเดลดอกไม้ 3D ชุดเริ่มต้น (กุหลาบ, ไฮเดรนเยีย, คาร์เนชัน, ใบยูคา, กอมุมฉาก, กอไล่ระดับข้างเค้ก) ที่แยก Material กลีบดอก/ใบ เปลี่ยนสีด้วย Color Picker หรือ Theme Palette ใน 1 คลิก + ใช้ `InstancedMesh` รองรับการวางหลายร้อยดอกแบบลื่น 60fps
  * `src/engine/glbFloralLoader.js`: ตัวรองรับโหลดไฟล์ `.glb` ดอกไม้สวย ๆ เพิ่มเข้าคลังได้ภายหลัง (แยก Material อัตโนมัติตามชื่อ mesh/material)
  * **Smart Snap & Stack (`src/engine/snapEngine.js`):** วางวัตถุติดพื้น `Y=0`, วางชั้นโฟมซ้อนกัน, และแปะป้าย PNG/ดอกไม้ติดผิวเค้กหรือฉากด้วย Raycast
* **Verification Checklist:**
  * สร้างเค้กเงิน 2 ชั้นในกล่องอะคริลิก และเค้ก 7 ชั้นสูง ~200 cm วางหน้าฉาก Backdrop 400×240 cm ในฉากเดียวกันได้
  * เปลี่ยนสีดอกไม้จากโทนแดง-ครีม เป็นชมพู-ฟ้า ภายใน 1 คลิกโดยใบยังเขียวอยู่
  * วางดอกไม้รวม 200+ ดอก แล้วยังหมุน 3D ได้ลื่นบนจอจำลอง Mobile

---

### Phase 3: Multi-Device UX (PC / iPad / Mobile) + เส้นบอกขนาด + Export ภาพ & สรุปราคา
> **How this serves the primary goal:** ทำให้จัดงานเร็วได้จริงบนมือถือหน้างาน, เปิดเส้นบอกขนาด `W×H×D` / `Ø×H` คำนวณราคาถูก, และเซฟภาพ 1 มุมหรือ 4 มุมอัตโนมัติส่งลูกค้าปิดการขายได้ทันที

* **สิ่งที่ต้องสร้าง:**
  * Responsive Studio Shell: Desktop 3-panel + คีย์ลัด (`G`, `R`, `D`, `Ctrl+Z`) และ Mobile Fullscreen + Bottom Sheet + ปุ่มโหมดชัด (`หมุนดู` / `เลื่อนของ` / `หมุนของ`) + ล็อกแกนพื้น `Y`
  * **Auto-Fit Camera** ตามสัดส่วนหน้าจอ (`PC 16:9` vs `Mobile 9:16`) ยืนยันพิกัดไม่ขยับ
  * `src/components/scene/DimensionGuides.jsx`: เส้นบอกขนาดอัตโนมัติทั้งขนาดรวมบูธ (`W × H × D`) และรายชิ้น (`W × H` หรือ `Ø × H`) สไตล์รูปตัวอย่างที่ 1–2
  * `src/engine/exportStudioImage.js`:
    * โหมดถ่ายมุมปัจจุบัน (2K/4K, ล็อกสัดส่วน `16:9` / `4:3` / `1:1` / `9:16`)
    * โหมด **ถ่าย 4 มุมอัตโนมัติ** (หน้าตรง, เฉียงซ้าย, เฉียงขวา, มุมบน) + สร้างแผ่น Presentation Spec Sheet รวม 1 ใบ
  * `src/utils/bomPricingCalculator.js` + `PricingSummaryModal.jsx`: คำนวณ ตร.ม. แผ่นโฟม/ฟิวเจอร์บอร์ด, พรม, โฟมเค้ก, จำนวนแบงค์/ยอดเงิน, ช่อดอกไม้, จุดไฟ → คิดราคาประเมิน + ปุ่มก๊อปสรุปส่ง LINE
* **Verification Checklist:**
  * ทดสอบเปิดฉากเดียวกันที่ viewport `1440×900` (PC), `1024×768` (iPad), และ `390×844` (iPhone) → ตำแหน่งวัตถุทุกชิ้นตรงเดิม 100%, ไม่มี horizontal overflow, และ Export ภาพจากมือถือได้เฟรม `16:9` เหมือนจากคอม
  * Unit tests (`node --test`) ตรวจสอบสูตรคำนวณ ตร.ม., จำนวนธนบัตรรอบวง, และราคาประเมินผ่าน 100%

---

### Phase 4: แยก Google Apps Script ชุดที่ 2 (`Studio 3D Media Reader`) + IndexedDB Cache + Supabase Zero-Egress Sync
> **How this serves the primary goal:** ทำให้งาน `0001` ที่ทำบนคอมเปิดดูและแก้ไขต่อบนมือถือพนักงานข้างนอกได้จริง พร้อมรูป PNG พื้นหลังใสครบทุกชิ้นโดยไม่ติดคอขวดและไม่กิน Supabase Egress

* **สิ่งที่ต้องสร้าง:**
  * `appscript_studio3d_media.gs` (ไฟล์สคริปต์ชุดที่ 2 พร้อมคู่มือ Deploy แยกบัญชี Gmail `Viewer` บนโฟลเดอร์ `Studio 3D PNG` และโฟลเดอร์แยก **`เพลง Studio 3D`**):
    * รองรับ `getAsset` / `getAssetsBatch` สำหรับรูป PNG หลังใส
    * **คลังเพลงประกอบวิดีโอ Google Drive (`studio3d_music`):** รองรับ `uploadAudio` (อัปโหลดไฟล์ MP3/M4A/WAV เข้าโฟลเดอร์เพลง), `listAudio` (ดึงรายชื่อเพลงทั้งหมดในคลังร้าน), และ `getAudio` (ส่งข้อมูลเพลงแบบ CORS-safe กลับมาแคชใน IndexedDB เพื่อให้ Video Studio เลือกเพลงจาก Google Drive มาใส่ตอนพรีวิวและ Export `.mp4` ได้ทันที)
  * `src/services/mediaCacheService.js`:
    * บีบอัด/คงพื้นหลังใส (`WebP alpha` / `PNG`, max `2048px`) ก่อนอัปโหลดผ่าน Apps Script #1
    * ดึงภาพและไฟล์เสียงเพลงผ่าน pipeline `IndexedDB (0ms) → Apps Script #2 (Batch + Concurrency Cap 3)` พร้อมระบบ LRU Cleanup (250 MB)
    * รองรับการวาง **ลิงก์ Google Drive โดยตรง** เพื่อแปลง/ดึงลงฉากเป็นแผ่น PNG 3D ทันที และการเชื่อมต่อแท็บ **คลังเพลง Google Drive** ใน `VideoStudioOverlay.jsx`
  * `database_scripts/add_studio3d_scenes.sql`: ตาราง `public.studio3d_scenes` (`scene_json`, `summary_json` รายละเอียดชิ้นส่วน/ราคาแยกชิ้น, `thumbnail_drive_id`, `asset_drive_ids[]`, `version` lock) + RLS
  * `src/services/sceneSyncService.js`:
    * ระบบ **Auto-Thumbnail on Save** (แอบแคปภาพรวมมุมเฉียง ~60–100 KB อัปขึ้น Google Drive พร้อมคำนวณ `summary_json` ทุกครั้งที่กดบันทึก)
    * ระบบ **Duplicate Scene** (คัดลอกงาน 1 คลิกใช้ `driveFileId` เดิมร่วมกัน) + **Safe Asset Reference Delete** (ห้ามลบรูปใน Drive ถ้ายังมีฉากอื่นใช้อยู่)
    * เช็ก `version` เทียบ IndexedDB ก่อนโหลด `scene_json` และรองรับพารามิเตอร์ `?sceneId=...&returnUrl=...` พร้อมปุ่ม **`← กลับ Flower2U`** ที่มุมบน
* **Verification Checklist:**
  * สร้างงาน `0001` บนเครื่อง/โปรไฟล์ A (อัปโหลด 3 รูป PNG ใส) → กดบันทึกได้ภาพหน้าปก Auto-Thumbnail → เปิดงาน `0001` บนเครื่อง/โปรไฟล์ B → รูป PNG หลังใสโหลดมาครบ 3 ชิ้น, ตำแหน่ง/ขนาด/ไฟตรงเป๊ะ 100%
  * กด **คัดลอกงาน `0001` → `0002`**, เปลี่ยนแบงค์ 20 → 1,000 แล้วลบ `0002` → ยืนยันรูป PNG ของงานต้นฉบับ `0001` ยังเปิดได้ครบ 100%
  * รีเฟรชหน้าเว็บครั้งที่ 2 → ตรวจ Network tab ยืนยันโหลดรูปจาก IndexedDB (`0` การเรียก Apps Script ซ้ำ) และ Supabase payload ≤ 40 KB

---

### Phase 5: หน้าศูนย์รวม `สตูดิโอ 3D` + Detail Modal ใน Flower2U (Sidebar ซ้าย + Bottom Nav ล่าง + Settings)
> **How this serves the primary goal:** ให้ทีมงานเปิดดูตารางรายการพร้อมรูปภาพรวม 3D เช็กขนาดและราคาแยกทีละชิ้นได้ไวจากใน Flower2U โดยไม่ต้องรอโหลดเอนจิน 3D และกดคัดลอกงานหรือทะลุไปแก้ไขบน Studio 3D ได้ในคลิกเดียว

* **สิ่งที่ต้องสร้าง (ฝั่ง `D:\WebappDreame\Flower2U`):**
  * สร้าง `src/Studio3DHub.jsx`: หน้าตารางงาน + การ์ดแกลเลอรีโชว์ **รูปภาพรวม 3D** ทุกงาน, ค้นหา/กรอง, ปุ่ม **`＋ สร้างงาน 3D ใหม่`** (เชื่อมไป Studio 3D), ปุ่มคัดลอกงาน
  * สร้าง `src/components/modals/Studio3DDetailModal.jsx`: เปิดเมื่อกดที่แถวงานเดิม — โชว์รูปภาพรวม (ขยายได้), ตารางรายการชิ้นส่วนทุกชิ้น (`กว้าง×สูง×ลึก` / `Ø×สูง` + ตร.ม. + ราคาแยกชิ้น), สรุปยอดแยกเงินธนบัตรกับค่าจัดทำ, ปุ่มก๊อปส่ง LINE, ปุ่ม **`📋 คัดลอกงาน`**, และปุ่มหลัก **`🎨 เปิดแก้ไขใน Studio 3D`** (`?sceneId=...&returnUrl=...`)
  * อัปเดต `vercel.json` (`rewrites` สำหรับ `/studio-3d-app` → `/studio-3d-app/index.html` ก่อน `/(.*)`) + สคริปต์ build รวม `Flower2U` และ `studio3d` ลง `dist/studio-3d-app/` ใน Vercel โปรเจกต์เดียว + dev proxy ใน `vite.config.js` เพื่อให้ใช้งานใต้โดเมนเดิม `https://flower2youlukyee.vercel.app/studio-3d-app/` กด Back กลับได้ทันทีและแชร์ Login Session ร่วมกัน
  * อัปเดต `src/App.jsx` (`navItems`, `TAB_ROUTES`, `ROUTE_TO_TAB`, Desktop Sidebar, Mobile Bottom Nav `shortLabelMap`) เพิ่มเมนู **`สตูดิโอ 3D`** และเพิ่มปุ่มลัดใน Modal โปรเจกต์
  * อัปเดต `src/Settings.jsx` เพิ่มสิทธิ์หน้า `Studio3D` ใน `DEFAULT_PERMISSION_MATRIX` / `SYSTEM_MODULES`, เพิ่มประเภทโฟลเดอร์ `studio3d` (`รูป PNG & พรีวิว สตูดิโอ 3D`) และ **`studio3d_music` (`เพลงประกอบวิดีโอ สตูดิโอ 3D`)** ใน `DRIVE_FOLDER_TYPES`, และเพิ่มช่องกรอก `Studio 3D URL` + `Studio 3D Media Reader Script URL`
  * **เชื่อมต่อระบบเช็กลิสต์ของ Flower2U แบบกดอัปเดตได้ในคลิกเดียว (`ส่ง/อัปเดตเข้าเช็กลิสต์`):**
    * เพิ่มปุ่ม **`ส่ง/อัปเดตเข้าเช็กลิสต์ของโปรเจกต์`** ในหน้าคิดราคาของ Studio 3D และใน `Studio3DDetailModal.jsx`
    * ส่งรายการวัสดุครบชุด (`materialsSummary`), ธนบัตรแยกชั้น/แยกชนิดแบงค์ (`20/50/100/500/1,000`), ขนาด & เส้นรอบวงของโพเดียม/เค้กแต่ละชั้น, และ **รูปถ่าย 3D แยกทีละชิ้น** (`capturePerObjectShowcase` ที่อัปขึ้น Google Drive เป็น Remote URL เท่านั้น — ห้าม Base64 ลง Supabase) เข้า `checklist_save_document` (`src/services/checklistService.js`)
    * **Smart Diff & Preserve Checkmarks:** หากโปรเจกต์มีเช็กลิสต์เดิมอยู่แล้ว ระบบจะเทียบรายการจาก `studio3d_object_id` เพื่ออัปเดตเฉพาะของ/ขนาด/รูปที่แก้ไขหรือเพิ่มใหม่ โดย **คงสถานะติ๊กถูกเดิม (`is_checked` / `ready`) ที่ทีมงานเตรียมไว้แล้วไม่ให้หาย**
* **Verification Checklist:**
  * ตรวจบน Chrome DevTools ทั้งจอ PC (`1280×800`) และ Mobile (`390×844`):
    * ปุ่ม `สตูดิโอ 3D` โชว์ครบทั้ง Sidebar ซ้ายและลิ้นชัก Bottom Nav ล่าง และซ่อนอัตโนมัติสำหรับ Role ที่ไม่ได้เปิดสิทธิ์
    * กดแถวงานเดิม → เปิด `Studio3DDetailModal` ไว 0ms แสดงรูปภาพรวม + รายการชิ้นส่วน + ราคาแยกชิ้นครบ, ปุ่ม Footer สูงเท่ากัน `44px` (`heightDelta: 0px`), ไม่มี overflow แนวนอน
    * กด **`เปิดแก้ไขใน Studio 3D`** → เปิดงานนั้นตรง ๆ และกด **`← กลับ Flower2U`** กลับมาเห็นอัปเดตล่าสุดทันที
  * `npm test` และ `npm run build` ใน Flower2U ผ่าน 100%

---

### Phase 6: End-to-End Verification & Real-World Stress Test
> **How this serves the primary goal:** พิสูจน์ว่าระบบพร้อมใช้งานหน้างานจริงทั้ง PC/iPad/Mobile ไม่ค้าง ไม่กินแรม ไม่รั่วข้อมูล และได้ภาพสวยระดับส่งลูกค้าปิดการขายได้ทันที

* **รายการตรวจสอบก่อนส่งมอบ:**
  1. จำลองสร้างฉากจริงครบ 2 แนว: **ฉาก Backdrop 400×240 cm + สแตนดี้ + ซุ้มโค้งเจาะรู + ดอกไม้ + ไฟพื้น** และ **เค้กเงิน 5 ชั้น + ป้าย PNG ปักบนเค้ก + กล่องอะคริลิก**
  2. ทดสอบ Cross-Device Sync (PC → Mobile) ยืนยันพิกัด/ขนาด/รูป PNG ใส 100%
  3. ตรวจสอบ Console Errors = `0`, WebGL Context Lost handling, และ Memory Dispose หลังสลับฉาก 10 รอบ
  4. ตรวจสอบ Anti-Patterns (grep ห้ามมี Base64 ใน Supabase payload, ห้ามมี `alert/confirm/prompt`, ห้ามมีข้อความ SQL/Dev ใน UI)
  5. รัน `npm test` และ `npm run build` ผ่านครบทั้ง 2 โปรเจกต์ (`Studio3D` + `Flower2U`)

---

## 10. ข้อตกลงและสิ่งที่ยังไม่ทำในรอบแรก (Explicit Deferrals)
* **การเรนเดอร์ Ray-Tracing แบบ Blender Cycles:** ใช้ WebGL Real-Time + Postprocessing Bloom แทน เพื่อความเร็วจัดเสร็จใน 5 นาทีและหมุนสดบนมือถือได้
* **ปั้นโมเดลดอกไม้ `.glb` ความละเอียดสูงแบบเฉพาะทาง:** เฟส 2 ใช้ Procedural 3D ที่เปลี่ยนสีได้ทันที + เตรียมช่องเสียบไฟล์ `.glb` รอไว้ให้เติมโมเดลสวย ๆ เพิ่มเองภายหลังได้ไม่จำกัด
* **ระบบ Realtime Co-Editing พร้อมกันวินาทีต่อวินาที (2 คนลากชิ้นเดียวกันพร้อมกัน):** ใช้ระบบ Save & Version Lock (แจ้งเตือนหากมีคนอัปเดตเวอร์ชันใหม่กว่า) ซึ่งเบา ประหยัด Egress และเหมาะกับหน้างานจริงมากกว่า
* **Cloudflare Worker CORS Edge Proxy:** เตรียม Architecture ให้สลับ URL ได้ทันที แต่เริ่มด้วย Google Apps Script ชุดที่ 2 (แยก Gmail `Viewer`) ก่อนเพื่อให้ใช้ระบบ Google ล้วนที่คุ้นเคยและไม่มีค่าใช้จ่ายเพิ่ม
