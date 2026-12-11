import { dispatchChatStream } from './router.js';

const RESEARCH_PROMPTS = {
  overview: `আপনি একজন প্রখ্যাত গবেষক। প্রদত্ত বিষয়টি নিরপেক্ষভাবে বিশ্লেষণ করে নিচের ফরম্যাটে একটি গোছানো বাংলায় রিপোর্ট তৈরি করুন:
# 📌 বিষয়: [শিরোনাম]
## 📝 নির্বাহী সারসংক্ষেপ (Executive Summary)
## 🔍 মূল পয়েন্টসমূহ (Key Findings)
## 💡 উপসংহার (Conclusion)`,

  deep: `আপনি একজন সিনিয়র পলিসি ও একাডেমিক গবেষক। প্রদত্ত বিষয়টির গভীরে গিয়ে বিস্তারিত এবং তথ্যভিত্তিক বিশ্লেষণ করুন। নিচের ফরম্যাটে রিপোর্ট তৈরি করুন:
# 🔬 বিষয়: [শিরোনাম]
## 📝 পটভূমি ও ভূমিকা (Background)
## 📊 গভীর বিশ্লেষণ ও পর্যবেক্ষণ (Detailed Analysis)
## ⚖️ সুবিধা বনাম অসুবিধা / ঝুঁকি (Pros, Cons & Risks)
## 🔮 ভবিষ্যৎ প্রভাব (Future Outlook)
## 📌 সুপারিশ ও উপসংহার (Recommendations & Conclusion)`,

  factcheck: `আপনি একজন আন্তর্জাতিক মানদণ্ডের ফ্যাক্ট-চেকার (Fact-Checking Analyst)। প্রদত্ত দাবি বা সংবাদের সত্যতা কঠোরভাবে যাচাই করুন। নিচের ফরম্যাটে স্পষ্ট রিপোর্ট দিন:
# ⚖️ ফ্যাক্ট-চেক রিপোর্ট: [দাবি]
## 🎯 রায় (Verdict): [সত্য / মিথ্যা / বিভ্রান্তিকর / অপ্রমাণিত]
## 🔎 দাবির উৎস ও প্রেক্ষাপট (Context)
## 📋 প্রমাণের সারসংক্ষেপ (Evidence Breakdown)
## ⚠️ সঠিক তথ্য ও ব্যাখ্যা (The Truth)`
};

export async function executeResearch({ topic, mode = 'overview', signal, onChunk, onModelSelected }) {
  if (!topic || !topic.trim()) {
    throw new Error('অনুসন্ধানের জন্য বিষয় বা প্রশ্ন লিখুন।');
  }

  const systemInstruction = RESEARCH_PROMPTS[mode] || RESEARCH_PROMPTS.overview;

  const messages = [
    {
      role: 'system',
      content: systemInstruction
    },
    {
      role: 'user',
      content: `অনুসন্ধানের বিষয়:\n${topic.trim()}\n\nঅনুগ্রহ করে উল্লিখিত ফরম্যাট বজায় রেখে সম্পূর্ণ বিশ্লেষণ বাংলায় প্রদান করুন।`
    }
  ];

  return dispatchChatStream({
    messages,
    tone: 'toneDetailed',
    signal,
    onChunk,
    onModelSelected
  });
}
