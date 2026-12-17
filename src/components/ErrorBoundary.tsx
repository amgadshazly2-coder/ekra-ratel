import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message;
    try {
      const parsed = JSON.parse(error.message);
      if (parsed?.error) {
        if (String(parsed.error).includes('Quota exceeded')) {
          readable = 'تم بلوغ الحد اليومي المجاني لقراءة أو كتابة قاعدة البيانات. يتجدد الرصيد تلقائياً في اليوم التالي.';
        } else if (String(parsed.error).includes('Missing or insufficient permissions')) {
          readable = `تعذر تنفيذ العملية لعدم توفر الصلاحية المطلوبة (${parsed.operationType} على ${parsed.path ?? 'المستند'}).`;
        } else {
          readable = parsed.error;
        }
      }
    } catch {
      // plain error message
    }
    return { hasError: true, message: readable };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div dir="rtl" className="min-h-screen bg-[#FAF7F0] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#FFFDF9] border border-[#E2D9C5] rounded-2xl p-8 text-center space-y-4">
            <AlertTriangle className="w-10 h-10 text-[#B88E44] mx-auto" />
            <h1 className="font-display text-2xl font-bold text-[#18201C]">
              حدث خطأ غير متوقع في الاتصال أو الصلاحيات
            </h1>
            <p className="text-sm text-[#4B5851] leading-7">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-medium rounded-lg hover:bg-[#083628] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>إعادة تحميل الصفحة</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
