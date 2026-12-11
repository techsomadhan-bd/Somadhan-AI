import { dispatchChatStream } from './router.js';

export async function runWebsiteAudit({ url, focus = 'full', signal, onChunk, onModelSelected }) {
  if (!url || !/^https?:\/\/.+/.test(url.trim())) {
    throw new Error('https:// সহ একটি সঠিক ওয়েবসাইট URL দিন।');
  }

  let fetchedHint = '';
  try {
    const res = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(url.trim())}`, { signal });
    if (res.ok) {
      const html = await res.text();
      const title = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || 'N/A';
      const desc = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i)?.[1] || 'Missing';
      const h1Count = (html.match(/<h1/gi) || []).length;
      const hasHttps = url.startsWith('https://');
      fetchedHint = `\n[Live HTML Check: Title="${title}", MetaDesc="${desc}", H1_Count=${h1Count}, HTTPS=${hasHttps}]`;
    }
  } catch {
    fetchedHint = '\n[CORS/Network restricted live HTML fetch; performing architectural & domain audit]';
  }

  const prompt = `আপনি একজন সিনিয়র Web Auditor ও Security/SEO Specialist। "${url}" ওয়েবসাইটটি "${focus}" ফোকাস অনুযায়ী অডিট করুন।${fetchedHint}

প্রথমে অবশ্যই নিচের মতো একটি স্কোর লাইন দিন:
SCORES: SEO=XX | SECURITY=XX | SPEED=XX | UX=XX (০-১০০ এর মধ্যে অনুমান/তথ্যভিত্তিক নম্বর)

তারপর বাংলায় নিচের ফরম্যাটে বিস্তারিত রিপোর্ট দিন:
## 🔍 ওভারভিউ ও আর্কিটেকচার
## 🛡️ সিকিউরিটি ও SSL চেকলিস্ট
## 📈 SEO ও মেটা অপ্টিমাইজেশন
## ⚡ পারফরম্যান্স ও ফিক্স করার পরামর্শ`;

  return dispatchChatStream({
    messages: [{ role: 'user', content: prompt }],
    tone: 'toneCoder',
    signal,
    onChunk,
    onModelSelected
  });
}
