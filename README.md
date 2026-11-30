# ENSE Pro

ระบบบริหารงานบุคคล (HR) — จัดการพนักงาน การเข้างาน การลา โอที กะการทำงาน และเงินเดือน

## เทคโนโลยีที่ใช้

- Vite
- TypeScript
- React
- shadcn/ui
- Tailwind CSS
- Supabase (ฐานข้อมูล, auth, edge functions)

## การพัฒนาในเครื่อง

ต้องมี Node.js และ npm ([ติดตั้งด้วย nvm](https://github.com/nvm-sh/nvm#installing-and-updating))

```sh
# ติดตั้ง dependencies
npm i

# รัน dev server (http://localhost:8080)
npm run dev
```

## คำสั่งที่ใช้บ่อย

```sh
npm run dev      # dev server พร้อม HMR
npm run build    # build สำหรับ production
npm run preview  # ดู production build ในเครื่อง
npm run lint     # ตรวจ ESLint
npm test         # รัน test (vitest)
```

## การ deploy

Production host บน Vercel โดย deploy อัตโนมัติจาก branch `main` บน GitHub
