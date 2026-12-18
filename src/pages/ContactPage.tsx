import React, { useState } from 'react';
import { CheckCircle2, Clock, MessageCircle, Send } from 'lucide-react';
import { FaqAccordion } from '../components/FaqAccordion';
import { RubElHizbIcon } from '../components/GeometricOrnament';

import { useAcademy } from '../context/AcademyContext';

export const ContactPage: React.FC = () => {
  const { submitInquiry } = useAcademy();
  const [name, setName] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [phone, setPhone] = useState('');
  const [topic, setTopic] = useState('استفسار عن الدورات');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !contactInfo.trim() || message.trim().length < 5) {
      setError('يرجى كتابة الاسم والبريد الإلكتروني ونص رسالة لا يقل عن 5 أحرف.');
      return;
    }
    setError('');
    setSending(true);
    const res = await submitInquiry({
      senderName: name.trim(),
      senderEmail: contactInfo.trim(),
      senderPhone: phone.trim(),
      subject: topic,
      message: message.trim(),
    });
    setSending(false);
    if (!res.ok) {
      setError(res.error || 'تعذر حفظ الرسالة.');
      return;
    }
    setSent(true);
  };

  const whatsappMessageUrl = `https://wa.me/201272118488?text=${encodeURIComponent(
    `السلام عليكم، استفسار لأكاديمية اقرأ ورتّل:\n` +
      `- الاسم: ${name.trim()}\n` +
      `- البريد: ${contactInfo.trim()}\n` +
      `- الموضوع: ${topic}\n` +
      `- الرسالة: ${message.trim()}`
  )}`;

  return (
    <div className="py-12 sm:py-16">
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8 space-y-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-5 space-y-6">
            <div className="flex items-center gap-2 text-sm font-medium text-[#B88E44]">
              <RubElHizbIcon className="w-4 h-4" />
              <span>التواصل والدعم</span>
            </div>
            <h1 className="font-display text-4xl font-bold text-[#18201C]">
              تواصل مع إدارة اقرأ ورتّل
            </h1>
            <p className="text-base leading-7 text-[#4B5851]">
              سواء كنت تبحث عن استشارة لتحديد الدورة الأنسب لك أو لابنك، أو لديك استفسار حول المواعيد أو الدورات، يسعدنا تواصلك.
            </p>

            <div className="p-6 bg-[#0D4A38] text-[#FAF7F0] rounded-2xl space-y-4">
              <div className="flex items-center gap-2.5 text-[#D4B475]">
                <MessageCircle className="w-5 h-5" />
                <span className="text-sm font-semibold">التواصل المباشر عبر واتساب</span>
              </div>
              <p className="text-sm leading-6 text-[#FAF7F0]/85">
                للرد السريع وتنسيق مواعيد الحصة الأولى مباشرة مع فريق التنسيق الإداري:
              </p>
              <a
                href="https://wa.me/201272118488"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-3 w-full py-3 px-4 bg-[#FAF7F0] text-[#0D4A38] text-sm font-semibold rounded-lg hover:bg-[#F3EDE0] transition-colors"
              >
                <span>مراسلة واتساب الآن</span>
                <span className="tabular-nums" dir="ltr">+20 127 211 8488</span>
              </a>
            </div>

            <div className="p-5 bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#18201C]">
                <Clock className="w-4 h-4 text-[#0D4A38]" />
                <span>ساعات الرد والتنسيق</span>
              </div>
              <p className="text-sm text-[#4B5851] leading-6">
                من السبت إلى الخميس · من 9:00 صباحاً حتى 9:00 مساءً بتوقيت القاهرة.
              </p>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-6 sm:p-8">
              <h2 className="font-display text-2xl font-bold text-[#18201C] mb-2">
                أرسل رسالة للإدارة
              </h2>
              <p className="text-sm text-[#4B5851] mb-6">
                اكتب تفاصيل استفسارك وأرسله مباشرة إلى فريق التنسيق عبر الواتساب.
              </p>

              {sent ? (
                <div className="py-10 text-center space-y-4">
                  <CheckCircle2 className="w-12 h-12 text-[#0D4A38] mx-auto" />
                  <h3 className="font-display text-2xl font-bold text-[#18201C]">تم تجهيز رسالتك بنجاح</h3>
                  <p className="text-sm text-[#4B5851] max-w-md mx-auto leading-6">
                    اضغط على الزر أدناه لإرسال نص استفسارك مباشرة إلى فريق التنسيق عبر واتساب.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <a
                      href={whatsappMessageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628]"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>إرسال عبر واتساب</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setSent(false);
                        setMessage('');
                      }}
                      className="px-5 py-2.5 bg-[#F3EDE0] text-[#18201C] text-sm font-medium rounded-lg hover:bg-[#E2D9C5] cursor-pointer"
                    >
                      إرسال رسالة أخرى
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">الاسم</label>
                      <input
                        type="text"
                        required
                        maxLength={100}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="الاسم الكامل"
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[#18201C] mb-1.5">البريد الإلكتروني</label>
                      <input
                        type="email"
                        required
                        dir="ltr"
                        maxLength={150}
                        value={contactInfo}
                        onChange={(e) => setContactInfo(e.target.value)}
                        placeholder="name@example.com"
                        className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[#18201C] mb-1.5">رقم الهاتف / واتساب (اختياري)</label>
                    <input
                      type="tel"
                      dir="ltr"
                      maxLength={40}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+20 1xxxxxxxxx"
                      className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm text-left"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[#18201C] mb-1.5">موضوع الرسالة</label>
                    <select
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                    >
                      <option value="استفسار عن الدورات">استفسار عن الدورات والرسوم</option>
                      <option value="تنسيق موعد حصة">تنسيق موعد الحصة الأولى</option>
                      <option value="التقديم كمعلم">استفسار خاص بتقديم المعلمين</option>
                      <option value="مقترح أو دعم">مقترح أو دعم فني</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-[#18201C] mb-1.5">تفاصيل الرسالة</label>
                    <textarea
                      rows={4}
                      required
                      maxLength={1000}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="اكتب استفسارك هنا..."
                      className="w-full px-3.5 py-2.5 bg-[#FAF7F0] border border-[#E2D9C5] rounded-lg text-sm"
                    />
                  </div>

                  {error && <p className="text-sm text-[#8F2D2D] font-medium">{error}</p>}

                  <button
                    type="submit"
                    disabled={sending}
                    className="inline-flex items-center gap-2 px-6 py-3 bg-[#0D4A38] disabled:opacity-60 text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] transition-colors cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>{sending ? 'جارٍ الإرسال...' : 'إرسال الرسالة'}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>

        <section className="pt-8 border-t border-[#E2D9C5] space-y-6">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-[#B88E44]">إيضاحات سريعة</p>
            <h2 className="font-display text-3xl font-bold text-[#18201C] mt-1">الأسئلة المتكررة</h2>
          </div>
          <FaqAccordion />
        </section>
      </div>
    </div>
  );
};
