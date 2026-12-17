import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lock, Server, ShieldCheck } from 'lucide-react';
import { useAcademy } from '../context/AcademyContext';

interface BootstrapStatusResponse {
  ok?: boolean;
  retired?: boolean;
  setupEnabled?: boolean;
  initialized?: boolean;
  message?: string;
}

export const SecretAdminSetupPage: React.FC = () => {
  const { navigate, focusHomepageLogin } = useAcademy();
  const [loading, setLoading] = useState(true);
  const [initialized, setInitialized] = useState<boolean | null>(null);
  const [serverNote, setServerNote] = useState('');

  useEffect(() => {
    let active = true;
    const checkStatus = async () => {
      setLoading(true);
      try {
        const res = await fetch('/api/secret-admin-setup/status');
        const data = (await res.json().catch(() => ({}))) as BootstrapStatusResponse;
        if (!active) return;
        if (typeof data.initialized === 'boolean') {
          setInitialized(data.initialized);
        }
        if (data.message) {
          setServerNote(data.message);
        }
      } catch {
        if (active) {
          setServerNote('تم إغلاق إنشاء حساب المدير العام عبر المتصفح نهائياً.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void checkStatus();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div dir="rtl" className="py-12 sm:py-16 bg-[#FAF7F0]">
      <div className="max-w-xl mx-auto px-5 sm:px-8">
        <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="space-y-2 border-b border-[#E2D9C5] pb-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#B88E44]">
              <ShieldCheck className="w-4 h-4" />
              <span>حالة التهيئة التأسيسية المحمية (Super Admin)</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#18201C]">
              تم إغلاق التأسيس العام عبر المتصفح
            </h1>
            <p className="text-xs sm:text-sm text-[#4B5851] leading-6">
              لأسباب أمنية، تم إيقاف إنشاء حساب المدير العام من صفحات الويب العامة نهائياً. تتم تهيئة حساب المدير العام الأول عبر مسار الخادم المحمي فقط.
            </p>
          </div>

          {loading ? (
            <div className="py-8 text-center text-sm text-[#4B5851]">
              جاري التحقق من حالة الخادم...
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-5 bg-[#FAF7F0] border border-[#DFC99B] rounded-xl flex items-start gap-3 text-sm text-[#18201C] leading-7">
                {initialized ? (
                  <CheckCircle2 className="w-5 h-5 text-[#0D4A38] mt-1 shrink-0" />
                ) : (
                  <Lock className="w-5 h-5 text-[#B88E44] mt-1 shrink-0" />
                )}
                <div className="space-y-1.5">
                  <p className="font-bold text-[#0D4A38]">
                    {initialized === true
                      ? 'حساب المدير العام الأول مهيأ ومفعّل ومُغلق ضد إعادة التأسيس.'
                      : 'مسار التأسيس عبر المتصفح مغلق بشكل دائم (HTTP 410).'}
                  </p>
                  <p className="text-xs text-[#4B5851]">
                    {serverNote ||
                      'لتشغيل التهيئة المستقلة للمرة الأولى على الخادم، استخدم أمر CLI الآمن أو نقطة النهاية الداخلية المحمية برمز النظام.'}
                  </p>
                </div>
              </div>

              <div className="p-4 bg-[#EEF5F1]/60 border border-[#0D4A38]/20 rounded-xl flex items-start gap-2.5 text-xs text-[#4B5851] leading-6">
                <Server className="w-4 h-4 text-[#0D4A38] mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold text-[#0D4A38]">ملاحظة للمشرف التقني:</p>
                  <p>
                    عند تسجيل الدخول لأول مرة بحساب المدير العام عبر نموذج الدخول الموحد، سيطلب النظام إلزامياً تعيين كلمة مرور دائمة جديدة قبل فتح لوحة التحكم.
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                <button
                  type="button"
                  onClick={focusHomepageLogin}
                  className="flex-1 py-3 px-4 bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold rounded-lg hover:bg-[#083628] cursor-pointer"
                >
                  الانتقال إلى تسجيل الدخول الموحد
                </button>
                <button
                  type="button"
                  onClick={() => navigate('home')}
                  className="py-3 px-5 bg-[#FAF7F0] border border-[#E2D9C5] text-[#18201C] text-sm font-medium rounded-lg hover:bg-[#F3EDE0] cursor-pointer"
                >
                  الصفحة الرئيسية
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
