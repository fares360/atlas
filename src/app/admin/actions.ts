"use server";

import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/supabase/current-user";
import { revalidatePath } from "next/cache";

function readPrice(formData: FormData) {
  const price = Number(formData.get("price"));
  if (!Number.isFinite(price) || price < 0) throw new Error("السعر غير صحيح");
  return price;
}

// 1. تعديل كتاب (تم الإصلاح: يحافظ على البيانات الداخلية ولا يمسحها)
export async function updateBook(id: string, formData: FormData) {
  await requireAdmin();
  const supabase = await createClient();
  

  const title = formData.get("title") as string;
  const price = readPrice(formData);
  const description = formData.get("description") as string;
  const is_available = formData.get("is_available") === "on"; 

  // ✅ الخطوة 1: جلب الميتاداتا الحالية قبل التعديل
  // هذا يمنع حذف التفاصيل (مثل الأقسام الفرعية، عدد الدروس، الأيقونات)
  const { data: currentBook } = await supabase
    .from("books")
    .select("metadata")
    .eq("id", id)
    .single();

  // تحويل البيانات لضمان وجود أوبجكت
  const currentMeta = (currentBook?.metadata as any) || {};

  // ✅ الخطوة 2: دمج البيانات القديمة مع التغيير الجديد
  const updatedMetadata = {
    ...currentMeta,        // احتفظ بكل البيانات القديمة كما هي
    is_available: is_available // عدل فقط حالة التوفر
  };

  // ✅ الخطوة 3: إرسال التحديث الآمن
  const { error } = await supabase
    .from("books")
    .update({ 
      title, 
      price, 
      description,
      metadata: updatedMetadata 
    })
    .eq("id", id);

  if (error) throw new Error(error.message);

  revalidatePath("/admin/books"); 
  revalidatePath("/atlas");
}

// 2. تعديل استشارة
export async function updateConsultation(id: string, formData: FormData) {
  await requireAdmin();
  const supabase = await createClient();
  
  
  const title = formData.get("title") as string;
  const price = readPrice(formData);
  const duration = formData.get("duration") as string;
  
  // استلام الوصف والمميزات
  const description = formData.get("description") as string;
  const featuresText = formData.get("features") as string;

  // تحويل نص المميزات (سطر بسطر) إلى مصفوفة
  const features = featuresText
    ? featuresText
        .split("\n")          // تقسيم النص عند كل سطر جديد
        .map(f => f.trim())   // إزالة المسافات الزائدة
        .filter(f => f !== "") // إزالة السطور الفارغة
    : [];

  // Keep whatever else is stored in metadata, as updateBook does
  const { data: current } = await supabase
    .from("consultation_types")
    .select("metadata")
    .eq("id", id)
    .single();

  const { error } = await supabase
    .from("consultation_types")
    .update({ 
      title, 
      price, 
      duration,
      metadata: {
        ...(current?.metadata ?? {}),
        description,
        features
      }
    })
    .eq("id", id);

  if (error) throw new Error(error.message);

  revalidatePath("/admin/consultations");
  revalidatePath("/consultations");
}