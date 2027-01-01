# CityMETER Road Accessibility — ผลตรวจ

**Release 0.3.8 (2027-01-01, cache tag `20270101-r5`):** citymeter-shell 0.16.0. The menu lists Condo for Sale, Condo for Rent and House for Sale, a link to a condominium or an estate of theirs opens it, and the list of what opens, grows or closes near a place names the place itself “here”. Otherwise this page looks and works as before. This demo's own tests pass.

**Release 0.3.7 (2027-01-01, cache tag `20270101-r4`):** citymeter-shell 0.15.0. A map that cannot start says why in plain words, a part of the page whose files a site does not hold leaves itself out, the market section says where a register does not reach, and a new block in it lists what opens, grows or closes near the place, each row with its year and the page it was read from. Otherwise this page looks and works as before. This demo's own tests pass.

**Release 0.3.6 (2027-01-01, cache tag `20270101-r1`):** citymeter-shell 0.14.0. The line under the answer that says use is counted also names the page of terms of use of the data. Otherwise shared code only: this page looks and works as before. This demo's own tests pass.

**Release 0.3.5 (2026-12-31, cache tag `20261231-r7`):** citymeter-shell 0.13.0. Shared code only: this page looks and works as before. This demo's own tests pass.

**Release 0.3.4 (2026-12-31, cache tag `20261231-r5`):** citymeter-shell 0.12.0: how much the page is used is counted in totals, without knowing who; a line under the answer says what is counted and turns it off. No data file changes. This demo's own tests pass.

**Release 0.3.3 (2026-12-31, cache tag `20261231-r1`):** citymeter-shell 0.11.0: a name typed opens what it means, every view has a short link to send, a place can be kept and set beside another, and the market section says its findings as cards with the people who live round a point. No data file changes. This demo's own tests pass.

รุ่น 0.3.2 · cache tag `20261230-r5` · ข้อมูลรุ่น 0.1.0 และ 0.3.0 (OpenStreetMap ณ 25 ธ.ค. 2569 เวลา 04:21 น.) · ตรวจเมื่อ 30 ธ.ค. 2569

## ผ่าน (ในเครื่อง)

| ตรวจอะไร | ผล |
|---|---|
| `npm test` | ผ่าน 285 จาก 286 ข้อ ไม่มีข้อไม่ผ่าน ข้อที่ข้ามเป็นเรื่องอาคาร 3 มิติซึ่งหน้านี้ไม่มี |
| `python3 -I -m pytest pipeline/tests` | ผ่าน 68 ข้อ |
| สองรอบคำนวณอิสระ | ไฟล์ข้อมูลเท่ากันทุกไบต์ และไฟล์ของข้อมูลรุ่น 0.1.0 ที่คำนวณซ้ำเท่ากับชุดที่เผยแพร่อยู่ทุกไบต์ (`receipts/access-run.json`) |
| ไฟล์ของรุ่นข้อมูล | 83 ไฟล์ของรุ่น 0.1.0 และ 81 ไฟล์ของรุ่น 0.3.0 ขนาดและ SHA-256 ตรงกับดัชนีทุกไฟล์ |
| ชื่อรูปแบบถนน | ทุกช่องตรงกับสัดส่วนและเกณฑ์ในดัชนี · เมืองเก่าและย่านตารางที่รู้จักขึ้นเป็นตาราง หมู่บ้านขึ้นเป็นทางเข้าเดียว (`tests/access-data.test.js`) |
| อ่านแผนที่ด้วยตาโดยไม่เห็นคำตอบ | จุดใหม่ 60 จุดที่สุ่มหลังตั้งเกณฑ์ ชื่อตรงกับคำตอบแรก 40% นับคำตอบที่สองด้วย 68% ผู้อ่านเป็นระบบ AI อีกระบบ รายละเอียดใน `DATA_METHOD.md` ข้อ 14 และ `receipts/pattern-eye-check.json` |
| ภาพรวมทั้งประเทศ | ช่องกว้างที่ขึ้นว่าถนนไม่กี่เส้นตรงกับไฟล์รายจังหวัดว่าไม่มีย่านแบบอื่นข้างใน |
| ยอดรวม | ถนนของช่องรวมกันเท่ากับจังหวัดและประเทศ · 226 เมือง กรุงเทพฯ และ 50 เขต มีครบและมีชื่อสองภาษา |
| ตัวอ่านของหน้าเทียบกับผลคำนวณ | เท่ากันครบ 160 ทำเลที่สุ่มไว้ |
| จุดอ้างอิง 15 จุดของข้อมูลรุ่น 0.1.0 | หน้าเว็บอ่านได้เท่ากับตัวอ่านอ้างอิง `yolk/lookup.mjs` ทุกจุด |
| สีตรงกับ LDS 0.9.7 และ Location Intelligence Profile | 122 รายการตรง ไม่มีรายการผิด |
| การล้นและขนาดปุ่ม (`scripts/audit-panel-overflow.mjs`) | 28 ชุด ชุดละ 34 มุมมอง ได้ 0 ประเด็น: กว้าง 320, 360, 393, 740 (แนวนอน), 800, 1024 และ 1440 px × ไทย อังกฤษ × พื้นสว่าง มืด |
| ตัวตรวจเดโมของครอบครัว | ผ่าน 14 จาก 15 ข้อ · 249 ไฟล์บนพอร์ทัล จากงบ 250 · ข้อที่ไม่ผ่านคือส่วนอ่านตลาดของชุดกลาง หน้านี้ยังไม่มีตั้งแต่รุ่น 0.1.8 |
| ขนาดที่โหลดครั้งแรก | 1.48 MiB รวมไลบรารีแผนที่ 0.25 MiB ไม่รวมแผนที่ฐาน (เพดาน 1.5 MiB) |
| ความลื่น | Chrome ที่ลดความเร็วซีพียูลง 4 เท่า (ไม่ใช่โทรศัพท์จริง): เปิดจังหวัดที่ไฟล์ใหญ่ที่สุดเสร็จใน 1.4 วินาที กดทำเลแล้วได้คำตอบใน 2.2 วินาที ช่วงที่หน้าค้างนานที่สุด 0.33 วินาที |

## บนหน้าจริง

### citymeter.pages.dev

ตรวจที่ <https://citymeter.pages.dev/roadaccessibility/> เมื่อ 30 ธ.ค. 2569 รุ่น 0.3.0 และ 0.3.1 รุ่น 0.3.2 ต่างกันที่การเลือกสถานที่ตัวอย่างของพื้นที่

| ตรวจอะไร | ผล |
|---|---|
| การเผยแพร่ | งานเผยแพร่ของพอร์ทัลเทียบไฟล์ที่ส่งจริงครบ 322 จาก 322 ข้อ และเมนูทุกเดโมตรงกัน (20:24 น. และ 20:31 น.) |
| ตัวเลขบนหน้าแรก | เปิดเมื่อ 20:25 น. หน้าบอกรุ่นข้อมูล 0.1.0 + 0.3.0 · เชียงใหม่ 79% กรุงเทพฯ 11% · เจ็ดภาค · 173, 13 และ 40 จาก 226 เมือง ตรงกับข้อมูล |
| หน้าจังหวัดร้อยเอ็ด | เปิดเมื่อ 20:33 น. เมืองและชุมชน 84% เป็นตาราง ทั้งประเทศ 41% ตรงกับข้อมูล |
| เมื่อเบราว์เซอร์วาดแผนที่ไม่ได้ | เบราว์เซอร์ที่ใช้เปิดเมื่อ 20:25 น. ไม่มี WebGL หน้าบอกว่าแผนที่โหลดไม่สำเร็จ แผงข้อมูลและตารางใช้ได้ครบ |
| แผนที่บนพอร์ทัลใน Chrome บน Mac | ดูแล้วในรุ่น 0.2.0 และ 0.2.1 เมื่อ 18:34–18:48 น. รุ่นนี้ยังไม่ได้ดู |

### GitHub Pages

ตรวจที่ <https://montri-th.github.io/roadaccessibility/> เมื่อ 30 ธ.ค. 2569 เวลา 20:22 น.: 382 ไฟล์ 134.3 MB ตรงกับ commit `89395de` ทุกไบต์ เปิดด้วย Chromium ที่วาดแผนที่ได้ (ไม่มีแผนที่ฐาน) ที่ทั้งประเทศ รอบตลาดทุ่งเจริญ ร้อยเอ็ด และสวนหลวงสแควร์ในภาษาอังกฤษจอกว้าง 393 px ไม่มีไฟล์ที่โหลดไม่ได้

## ยังไม่ได้ตรวจ

- โทรศัพท์จริง, Safari, Firefox และโปรแกรมอ่านหน้าจอ
- ชื่อรูปแบบถนนกับคนในพื้นที่ และความเข้าใจของผู้ใช้จริง (`../PRODUCT_STATEMENT.md` ข้อ 8)

## วิธีตรวจซ้ำ

```sh
npm test
node scripts/dev/serve.mjs --sibling administrativearea=<โฟลเดอร์> --sibling pharmacy=<โฟลเดอร์> --sibling road=<โฟลเดอร์>
node scripts/audit-panel-overflow.mjs '{"width":393,"height":740,"mobile":true,"lang":"th","theme":"light","areas":["TH","BKK","KBI","BKK/D/1047"],"picks":[[16.0511,103.6491],[13.7373,100.5605],[12.85,99.3]]}'
node <repo ของหน้ารวม>/scripts/check-new-demo.mjs . --family <repo ของเดโมในครอบครัว>
```
