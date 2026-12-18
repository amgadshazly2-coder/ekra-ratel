-- ============================================================================
-- «اقرأ ورتّل» — Storage Bucket & Real Course Catalog Seed
-- Migration 003: Private course-materials bucket + 3 official courses only
-- ZERO fake students, fake teachers, fake enrollments, or demo data.
-- ============================================================================

-- Private Storage bucket for protected course materials
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'course-materials',
  'course-materials',
  false,
  52428800,
  array[
    'application/pdf',
    'audio/mpeg',
    'audio/mp4',
    'audio/wav',
    'audio/ogg',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Storage RLS: Only approved teachers can upload/update/delete course materials
drop policy if exists "course_materials_storage_teacher_all" on storage.objects;
create policy "course_materials_storage_teacher_all" on storage.objects
  for all to authenticated
  using (bucket_id = 'course-materials' and public.is_approved_teacher())
  with check (bucket_id = 'course-materials' and public.is_approved_teacher());

-- Storage RLS: Approved students with active course_access can download
-- Object path convention: {course_id}/{filename}
drop policy if exists "course_materials_storage_student_read" on storage.objects;
create policy "course_materials_storage_student_read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'course-materials'
    and public.is_approved_student()
    and exists (
      select 1 from public.course_access ca
      where ca.student_id = auth.uid()
        and ca.course_id = split_part(name, '/', 1)
        and ca.access_status = 'active'
        and (ca.expires_at is null or ca.expires_at > timezone('utc', now()))
    )
  );

-- Seed the 3 official courses (catalog metadata only — no fake user records)
insert into public.courses (
  id, title, subtitle, category, category_label, price_egp, billing_label,
  billing_type, total_lessons, lessons_count_text, lesson_duration_minutes,
  active, target_audience, image, summary, prerequisites, outcomes, syllabus
)
values
  (
    'noor-albayan',
    'نور البيان في التأسيس والقراءة',
    'تأسيس القراءة العربية والقرآنية بالتشكيل المتدرج',
    'foundation',
    'تأسيس القراءة',
    250,
    'لـ 10 حصص',
    'per_10_lessons',
    10,
    '10 حصص متدرجة',
    45,
    true,
    'المبتدئون والناشئة من سن 5 سنوات والكبار غير المتقنين للقراءة بالتشكيل',
    '/src/assets/images/course_noor_card_1797511664964.jpg',
    'منهج عملي رصين يأخذ بيد المتعلم من تمييز الحروف ومخارجها الصحيحة، مروراً بالحركات والمدود والتنوين والسكون والتشديد، وصولاً إلى القراءة المستقلة من المصحف الشريف بثقة وطلاقة.',
    'لا يُشترط معرفة مسبقة بالقراءة؛ تُحدَّد نقطة البداية في الحصة التقييمية الأولى.',
    '["إتقان نطق الحروف الهجائية ومخارجها الأساسية دون لحن","التمييز الصوتي والكتابي بين الحركات القصيرة والطويلة والمدود الثلاثة","تهجّي الكلمات القرآنية المركبة وقراءة قصار السور بالتشكيل الصحيح","تأسيس قاعدة متينة للانتقال السلس إلى علم التجويد والحفظ"]'::jsonb,
    '[{"moduleNumber":"01","title":"الحروف الهجائية والحركات القصيرة","topics":"مخارج الحروف الأساسية، الفتحة والكسرة والضمة، والتمييز بين الحروف المتشابهة رسمياً وصوتياً."},{"moduleNumber":"02","title":"المدود الطبيعية والتنوين","topics":"الألف والواو والياء المدية، ضبط مقدار المد الطبيعي، وأنواع التنوين بالفتح والكسر والضم."},{"moduleNumber":"03","title":"السكون واللام القمرية والشمسية","topics":"نطق الحرف الساكن بالاستعانة بما قبله، التمييز العملي بين اللام القمرية واللام الشمسية."},{"moduleNumber":"04","title":"الشدة وتطبيقات التلاوة من المصحف","topics":"الشدة مع الحركات والتنوين، همزة الوصل، وقراءة نماذج متكاملة من جزء عمّ."}]'::jsonb
  ),
  (
    'tuhfat-alatfal',
    'تحفة الأطفال وأحكام التجويد',
    'دراسة المتن نظماً وفهماً وتطبيقاً عملياً من المصحف',
    'tajweed-text',
    'متون وتجويد',
    250,
    'لـ 10 حصص',
    'per_10_lessons',
    10,
    '10 حصص تطبيقية',
    45,
    true,
    'الطلاب المجيدون للقراءة العربية الراغبون في ضبط أحكام التجويد من أصل منظوم',
    '/src/assets/images/course_tuhfat_card_1797511663105.jpg',
    'برنامج يجمع بين حفظ أبيات منظومة تحفة الأطفال للشيخ سليمان الجمزوري وفهم معانيها بأسلوب ميسّر، مع ربط كل باب بأمثلة تطبيقية مباشرة من القرآن الكريم.',
    'القدرة على قراءة القرآن الكريم بالتشكيل قراءة صحيحة.',
    '["حفظ وفهم أبواب منظومة تحفة الأطفال كاملة (61 بيتاً)","تطبيق أحكام النون الساكنة والتنوين والميم الساكنة عملياً أثناء التلاوة","معرفة أنواع اللامات الساكنة وعلاقات الحروف (المتماثلين والمتقاربين والمتجانسين)","إتقان أقسام المد الأصلي والفرعي ومقاديرها المنضبطة"]'::jsonb,
    '[{"moduleNumber":"01","title":"المقدمة وأحكام النون الساكنة والتنوين","topics":"الإظهار الحلقي، الإدغام بغنة وبغير غنة، الإقلاب، والإخفاء الحقيقي مع التطبيق من المصحف."},{"moduleNumber":"02","title":"النون والميم المشددتان وأحكام الميم الساكنة","topics":"تحقيق الغنة بمقدار حركتين، والإخفاء الشفوي، وإدغام المتماثلين، والإظهار الشفوي."},{"moduleNumber":"03","title":"لام أل ولام الفعل وأقسام التماثل والتقارب","topics":"حكم لام التعريف ولام الفعل والاسم والحرف، وضبط المثلين والمتقاربين والمتجانسين."},{"moduleNumber":"04","title":"أبواب المدود ومراجعة المنظومة كاملة","topics":"المد الطبيعي، المتصل، المنفصل، العارض للسكون، والمد اللازم الكلمي والحرفي."}]'::jsonb
  ),
  (
    'tajweed-correction',
    'تصحيح التلاوة والتجويد التطبيقي',
    'حلقات متابعة منتظمة لضبط المخارج والأداء القرآني',
    'recitation',
    'تلاوة وتطبيق',
    250,
    'شهرياً',
    'monthly',
    8,
    '8 حصص شهرية (حصتان أسبوعياً)',
    45,
    true,
    'المتعلمون الحريصون على الورد القرآني المتقن وتصحيح الأخطاء الخفية والجلية',
    '/src/assets/images/course_tajweed_card_1797511663988.jpg',
    'مسار مستمر يركز على الاستماع الدقيق لتلاوة الطالب وتصحيح مخارج الحروف وصفاتها، وضبط الغنن والمدود والوقف والابتداء، مع خطة شهرية موثقة لتقدم الأداء.',
    'إجادة القراءة من المصحف؛ ويُصمَّم المنهج التطبيقي حسب مستوى كل طالب.',
    '["تنقية التلاوة من اللحن الجلي واللحن الخفي تدريجياً","ضبط صفات الحروف كالتفخيم والترقيق والقلقلة والهمس والرخاوة","إجادة أحكام الوقف والابتداء والوصل بين الآيات","الاستمرار على ورد تلاوة أو مراجعة أسبوعي تحت إشراف مباشر"]'::jsonb,
    '[{"moduleNumber":"01","title":"التقييم التشخيصي وبناء خطة التلاوة","topics":"سماع قراءة أولية لتحديد مواطن القوة ومواضع التصحيح في المخارج والصفات."},{"moduleNumber":"02","title":"مخارج الحروف وضبط التفخيم والترقيق","topics":"التمييز العملي بين الحروف المتقاربة في المخرج، ومراتب التفخيم وترقيق الألف واللام والراء."},{"moduleNumber":"03","title":"توازن الغنن والمدود والوقف والابتداء","topics":"موازنة أزمنة الغنن والمدود في القراءة المتصلة، وفهم علامات الوقف في المصحف."},{"moduleNumber":"04","title":"التلاوة المسترسلة والتقويم الشهري","topics":"مراجعة السور المقررة وتقييم التقدم الشهري مع توصيات الحفظ والمراجعة."}]'::jsonb
  )
on conflict (id) do update set
  title = excluded.title,
  subtitle = excluded.subtitle,
  price_egp = excluded.price_egp,
  billing_label = excluded.billing_label,
  total_lessons = excluded.total_lessons,
  lessons_count_text = excluded.lessons_count_text,
  summary = excluded.summary,
  outcomes = excluded.outcomes,
  syllabus = excluded.syllabus;
