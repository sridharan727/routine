import React, { useState, useEffect, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithCustomToken, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, setDoc, getDoc, collection, onSnapshot, query, addDoc, deleteDoc, updateDoc } from 'firebase/firestore';
import { 
  Activity, 
  Moon, 
  Plus, 
  Trash2, 
  TrendingUp, 
  Calendar,
  CheckCircle2,
  BookOpen,
  Sun,
  ArrowDownCircle,
  Settings,
  Target,
  Zap,
  Flame,
  Droplets,
  BrainCircuit,
  PieChart as PieIcon,
  Sparkles,
  RefreshCw,
  X,
  MessageSquare
} from 'lucide-react';

// --- FIREBASE CONFIG ---
const firebaseConfig = JSON.parse(__firebase_config);
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'upsc-tracker-v4';

const SUBJECTS = ["General Studies", "Optional", "CSAT", "Current Affairs", "Revision", "Mock Test"];

// --- GEMINI API HELPERS ---
const apiKey = "";
const GEN_MODEL = "gemini-2.5-flash-preview-09-2025";

async function callGemini(prompt, systemInstruction = "") {
  let delay = 1000;
  for (let i = 0; i < 5; i++) {
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEN_MODEL}:generateContent?key=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          systemInstruction: { parts: [{ text: systemInstruction }] }
        })
      });
      if (!response.ok) throw new Error("API Limit reached");
      const result = await response.json();
      return result.candidates?.[0]?.content?.parts?.[0]?.text || "No response generated.";
    } catch (err) {
      if (i === 4) throw err;
      await new Promise(resolve => setTimeout(resolve, delay));
      delay *= 2;
    }
  }
}

const App = () => {
  const [user, setUser] = useState(null);
  const [logs, setLogs] = useState([]);
  const [settings, setSettings] = useState({
    monthlyBudget: 20000,
    examDate: '2025-05-25',
    userName: 'Aspirant'
  });
  
  const [activeTab, setActiveTab] = useState('tracker'); 
  const [aiModal, setAiModal] = useState({ open: false, content: '', title: '', loading: false });
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    sleep: '',
    study: '',
    subject: 'General Studies',
    exercise: '',
    wokeAt5: false,
    spending: '',
    water: 8,
    focus: 5
  });

  // --- AUTH & DATA SYNC ---
  useEffect(() => {
    const initAuth = async () => {
      if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
        await signInWithCustomToken(auth, __initial_auth_token);
      } else {
        await signInAnonymously(auth);
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, setUser);
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;

    const settingsRef = doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'global');
    getDoc(settingsRef).then(docSnap => {
      if (docSnap.exists()) setSettings(docSnap.data());
    });

    const logsCol = collection(db, 'artifacts', appId, 'users', user.uid, 'logs');
    const unsubscribe = onSnapshot(logsCol, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setLogs(data.sort((a, b) => new Date(b.date) - new Date(a.date)));
    }, (error) => console.error("Snapshot error:", error));

    return () => unsubscribe();
  }, [user]);

  // --- CALCULATIONS ---
  const stats = useMemo(() => {
    if (!logs.length) return { remainingDays: 0, currentStreak: 0, totalSpent: 0, remaining: settings.monthlyBudget, avgStudy: 0, wakeUpSuccess: 0 };

    const today = new Date();
    const examDate = new Date(settings.examDate);
    const diffTime = examDate - today;
    const remainingDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    let streak = 0;
    const sortedLogs = [...logs].sort((a,b) => new Date(b.date) - new Date(a.date));
    for (let log of sortedLogs) {
      if (log.wokeAt5) streak++;
      else break;
    }

    const currentMonth = today.getMonth();
    const monthlyLogs = logs.filter(log => new Date(log.date).getMonth() === currentMonth);
    const totalSpent = monthlyLogs.reduce((acc, curr) => acc + (parseFloat(curr.spending) || 0), 0);
    const avgStudy = (logs.reduce((acc, curr) => acc + (parseFloat(curr.study) || 0), 0) / logs.length).toFixed(1);
    const wakeUpSuccess = ((logs.filter(l => l.wokeAt5).length / logs.length) * 100).toFixed(0);

    return { remainingDays, currentStreak: streak, totalSpent, remaining: settings.monthlyBudget - totalSpent, avgStudy, wakeUpSuccess };
  }, [logs, settings]);

  // --- AI FEATURES ---
  const generateAiStrategy = async () => {
    setAiModal({ open: true, loading: true, title: '✨ AI Prep Strategy', content: '' });
    const studyHistory = logs.slice(0, 5).map(l => `${l.date}: ${l.study}hrs on ${l.subject}`).join(', ');
    const prompt = `Based on my recent study logs: ${studyHistory}. My exam is on ${settings.examDate}. Give me a short, highly focused UPSC strategy for next week. Keep it bulleted and encouraging.`;
    const system = "You are an elite UPSC mentor with 20 years of experience. Your advice is concise, strategic, and direct.";
    
    try {
      const res = await callGemini(prompt, system);
      setAiModal(prev => ({ ...prev, loading: false, content: res }));
    } catch (e) {
      setAiModal(prev => ({ ...prev, loading: false, content: "Failed to connect to mentor. Check connection." }));
    }
  };

  const generateMockQuestions = async () => {
    if (!formData.study || formData.study === 0) {
      alert("Please enter study hours and subject first!");
      return;
    }
    setAiModal({ open: true, loading: true, title: '✨ Daily Mock Challenge', content: '' });
    const prompt = `I studied ${formData.subject} for ${formData.study} hours today. Generate 3 UPSC-style multiple choice questions based on typical ${formData.subject} syllabus, along with explanations. Use standard UPSC difficulty.`;
    const system = "You are a UPSC examiner. You create high-quality, conceptually deep questions that test clarity rather than rote memory.";
    
    try {
      const res = await callGemini(prompt, system);
      setAiModal(prev => ({ ...prev, loading: false, content: res }));
    } catch (e) {
      setAiModal(prev => ({ ...prev, loading: false, content: "Failed to generate questions. Try again later." }));
    }
  };

  const getFinancialAdvice = async () => {
    setAiModal({ open: true, loading: true, title: '✨ AI Financial Coach', content: '' });
    const prompt = `My monthly budget is ₹${settings.monthlyBudget}. I have spent ₹${stats.totalSpent} and have ₹${stats.remaining} left. Analyze my burn rate and give me 3 specific tips to save money for my studies. Be slightly firm but helpful.`;
    const system = "You are a practical financial advisor for students. You value frugality and long-term planning.";
    
    try {
      const res = await callGemini(prompt, system);
      setAiModal(prev => ({ ...prev, loading: false, content: res }));
    } catch (e) {
      setAiModal(prev => ({ ...prev, loading: false, content: "The coach is busy. Try again shortly." }));
    }
  };

  // --- HANDLERS ---
  const saveEntry = async (e) => {
    e.preventDefault();
    if (!user) return;
    const entry = { ...formData, timestamp: Date.now(), sleep: Number(formData.sleep), study: Number(formData.study), exercise: Number(formData.exercise), spending: Number(formData.spending), water: Number(formData.water), focus: Number(formData.focus) };
    await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'logs'), entry);
    setFormData({ ...formData, sleep: '', study: '', exercise: '', spending: '', wokeAt5: false });
  };

  const deleteEntry = async (id) => {
    if (!user) return;
    await deleteDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'logs', id));
  };

  const updateSetting = async (key, val) => {
    if (!user) return;
    const newSettings = { ...settings, [key]: val };
    setSettings(newSettings);
    await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'global'), newSettings);
  };

  if (!user) return <div className="flex h-screen items-center justify-center bg-slate-50 text-slate-500 font-bold">Initializing Mission Control...</div>;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans p-4 md:p-6">
      <div className="max-w-7xl mx-auto">
        
        {/* MODAL FOR AI RESPONSES */}
        {aiModal.open && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <div className="bg-white w-full max-w-2xl rounded-[32px] shadow-2xl overflow-hidden animate-in zoom-in duration-200">
              <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-indigo-50/50">
                <h3 className="font-black text-indigo-900 flex items-center gap-2">
                  <Sparkles size={18} />
                  {aiModal.title}
                </h3>
                <button onClick={() => setAiModal({ ...aiModal, open: false })} className="p-2 hover:bg-white rounded-full transition-colors">
                  <X size={20} className="text-slate-400" />
                </button>
              </div>
              <div className="p-8 max-h-[70vh] overflow-y-auto">
                {aiModal.loading ? (
                  <div className="flex flex-col items-center justify-center py-12 gap-4">
                    <RefreshCw className="animate-spin text-indigo-500" size={40} />
                    <p className="text-slate-500 font-bold animate-pulse">Consulting Gemini Intelligence...</p>
                  </div>
                ) : (
                  <div className="prose prose-slate max-w-none">
                    <div className="whitespace-pre-wrap text-slate-700 leading-relaxed font-medium">
                      {aiModal.content}
                    </div>
                  </div>
                )}
              </div>
              <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end">
                <button onClick={() => setAiModal({ ...aiModal, open: false })} className="px-6 py-2 bg-indigo-600 text-white rounded-xl font-bold shadow-md hover:bg-indigo-700 transition-all">
                  Understood
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TOP STATUS BAR */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Days to Exam', val: `${stats.remainingDays} Days`, icon: <Target />, color: 'rose' },
            { label: '5 AM Streak', val: `${stats.currentStreak} Days`, icon: <Flame />, color: 'orange' },
            { label: 'Study Avg', val: `${stats.avgStudy}h/day`, icon: <Zap />, color: 'indigo' },
          ].map((item, idx) => (
            <div key={idx} className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200 flex items-center gap-4">
              <div className={`w-12 h-12 bg-${item.color}-100 text-${item.color}-600 rounded-xl flex items-center justify-center shrink-0`}>
                {item.icon}
              </div>
              <div>
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{item.label}</p>
                <p className="text-xl font-black text-slate-800">{item.val}</p>
              </div>
            </div>
          ))}
          <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200 flex items-center justify-center">
            <div className="flex bg-slate-100 p-1 rounded-xl w-full">
              <button onClick={() => setActiveTab('tracker')} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${activeTab === 'tracker' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500'}`}>Daily Log</button>
              <button onClick={() => setActiveTab('analysis')} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${activeTab === 'analysis' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500'}`}>Insights</button>
            </div>
          </div>
        </div>

        {activeTab === 'tracker' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* LEFT: FINANCIAL & AI TOOLS */}
            <div className="lg:col-span-3 space-y-6">
              <div className="bg-white p-6 rounded-[32px] shadow-sm border border-slate-200">
                <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-6">Budget Health</h3>
                <div className="flex justify-center mb-6">
                  <div className="relative w-28 h-28">
                    <svg viewBox="0 0 32 32" className="w-full h-full -rotate-90">
                      <circle r="16" cx="16" cy="16" fill="#f1f5f9" />
                      <circle r="16" cx="16" cy="16" fill="transparent" stroke={stats.remaining < 2000 ? "#ef4444" : "#6366f1"} strokeWidth="32" strokeDasharray={`${Math.min(100, (stats.totalSpent / settings.monthlyBudget) * 100)} 100`} />
                    </svg>
                    <div className="absolute inset-0 flex items-center justify-center bg-white rounded-full m-3 shadow-sm">
                      <span className="text-xs font-black">{Math.max(0, 100 - Math.round((stats.totalSpent / settings.monthlyBudget) * 100))}%</span>
                    </div>
                  </div>
                </div>
                <div className="space-y-4">
                  <div className="flex justify-between items-end">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Left</p>
                    <p className="text-lg font-black text-slate-800">₹{stats.remaining.toLocaleString()}</p>
                  </div>
                  <button 
                    onClick={getFinancialAdvice}
                    className="w-full py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl text-xs font-black flex items-center justify-center gap-2 border border-rose-100 transition-all"
                  >
                    ✨ Get Savings Advice
                  </button>
                </div>
              </div>

              <div className="bg-slate-900 p-6 rounded-[32px] shadow-xl text-white">
                <h3 className="text-xs font-bold text-slate-400 uppercase mb-4 flex items-center gap-2">
                  <Sparkles size={14} className="text-indigo-400" />
                  AI Study Tools
                </h3>
                <div className="space-y-3">
                  <button 
                    onClick={generateAiStrategy}
                    className="w-full py-4 bg-white/5 hover:bg-white/10 rounded-2xl text-left px-4 transition-all border border-white/5"
                  >
                    <p className="text-xs font-bold text-white mb-0.5">✨ AI Weekly Strategy</p>
                    <p className="text-[10px] text-slate-500">Analyze my log history</p>
                  </button>
                  <button 
                    onClick={generateMockQuestions}
                    className="w-full py-4 bg-white/5 hover:bg-white/10 rounded-2xl text-left px-4 transition-all border border-white/5"
                  >
                    <p className="text-xs font-bold text-white mb-0.5">✨ AI Question Bank</p>
                    <p className="text-[10px] text-slate-500">Based on today's subject</p>
                  </button>
                </div>
              </div>

              <div className="bg-white p-6 rounded-[32px] border border-slate-200">
                <h3 className="text-[10px] font-black text-slate-400 uppercase mb-4">Quick Settings</h3>
                <div className="space-y-3">
                  <input type="number" value={settings.monthlyBudget} onChange={e => updateSetting('monthlyBudget', e.target.value)} className="w-full bg-slate-50 border-slate-200 rounded-xl p-3 text-xs font-bold" placeholder="Monthly Budget" />
                  <input type="date" value={settings.examDate} onChange={e => updateSetting('examDate', e.target.value)} className="w-full bg-slate-50 border-slate-200 rounded-xl p-3 text-xs font-bold" />
                </div>
              </div>
            </div>

            {/* MIDDLE: MAIN FORM */}
            <div className="lg:col-span-5">
              <div className="bg-white p-8 rounded-[40px] shadow-sm border border-slate-200 sticky top-8">
                <div className="flex items-center justify-between mb-8">
                  <h2 className="text-xl font-black text-slate-800">Daily Log</h2>
                  <div className="text-[10px] font-bold bg-indigo-50 text-indigo-600 px-3 py-1 rounded-full uppercase tracking-widest">Entry</div>
                </div>

                <form onSubmit={saveEntry} className="space-y-5">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="col-span-2">
                      <label className="block text-[10px] font-black uppercase text-slate-400 mb-2">Preparation Date</label>
                      <input type="date" value={formData.date} onChange={e => setFormData({...formData, date: e.target.value})} className="w-full bg-slate-50 border-slate-200 rounded-2xl p-4 font-bold" />
                    </div>

                    <div className="col-span-2 p-5 bg-orange-50/50 border border-orange-100 rounded-[28px] flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-orange-500 shadow-sm"><Sun size={20}/></div>
                        <div>
                          <p className="text-sm font-black text-orange-900 leading-none">5 AM Discipline</p>
                          <p className="text-[10px] font-bold text-orange-600 mt-1 uppercase">Persistence</p>
                        </div>
                      </div>
                      <input type="checkbox" checked={formData.wokeAt5} onChange={e => setFormData({...formData, wokeAt5: e.target.checked})} className="w-6 h-6 rounded-lg accent-orange-500 cursor-pointer" />
                    </div>

                    <div className="col-span-2 grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-400 mb-2">Subject</label>
                        <select value={formData.subject} onChange={e => setFormData({...formData, subject: e.target.value})} className="w-full bg-slate-50 border-slate-200 rounded-2xl p-4 text-sm font-bold">
                          {SUBJECTS.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-400 mb-2">Study Hrs</label>
                        <input type="number" step="0.5" value={formData.study} onChange={e => setFormData({...formData, study: e.target.value})} className="w-full bg-slate-50 border-slate-200 rounded-2xl p-4 font-bold" placeholder="0.0" />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-400 mb-2">Spending (₹)</label>
                      <input type="number" value={formData.spending} onChange={e => setFormData({...formData, spending: e.target.value})} className="w-full bg-slate-50 border-slate-200 rounded-2xl p-4 font-bold" placeholder="0" />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-400 mb-2">Sleep (Hrs)</label>
                      <input type="number" step="0.5" value={formData.sleep} onChange={e => setFormData({...formData, sleep: e.target.value})} className="w-full bg-slate-50 border-slate-200 rounded-2xl p-4 font-bold" placeholder="7" />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                     <div className="bg-blue-50/50 p-4 rounded-2xl border border-blue-100 flex items-center justify-between">
                        <Droplets className="text-blue-500" size={18} />
                        <input type="number" value={formData.water} onChange={e => setFormData({...formData, water: e.target.value})} className="w-10 bg-transparent text-center font-bold text-blue-900 focus:outline-none" />
                      </div>
                      <div className="bg-purple-50/50 p-4 rounded-2xl border border-purple-100 flex items-center justify-between">
                        <BrainCircuit className="text-purple-500" size={18} />
                        <input type="number" max="10" min="1" value={formData.focus} onChange={e => setFormData({...formData, focus: e.target.value})} className="w-10 bg-transparent text-center font-bold text-purple-900 focus:outline-none" />
                      </div>
                  </div>

                  <button type="submit" className="w-full py-4 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-[24px] transition-all shadow-xl shadow-indigo-100 flex items-center justify-center gap-2">
                    Submit Daily Journal
                  </button>
                </form>
              </div>
            </div>

            {/* RIGHT: TIMELINE */}
            <div className="lg:col-span-4">
              <div className="bg-white rounded-[40px] shadow-sm border border-slate-200 overflow-hidden h-full max-h-[800px] flex flex-col">
                <div className="p-6 bg-slate-50/50 border-b border-slate-100 flex justify-between items-center">
                  <h3 className="font-black text-slate-800">Study Timeline</h3>
                  <span className="text-[10px] font-black text-slate-400 uppercase">{logs.length} Days</span>
                </div>
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {logs.map(log => (
                    <div key={log.id} className="p-4 rounded-[24px] border border-slate-100 hover:border-indigo-100 hover:bg-indigo-50/20 transition-all relative group">
                      <div className="flex justify-between items-start">
                        <div className="flex items-center gap-3">
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-xs ${log.wokeAt5 ? 'bg-orange-100 text-orange-600' : 'bg-slate-100 text-slate-400'}`}>
                            {new Date(log.date).getDate()}
                          </div>
                          <div>
                            <p className="text-xs font-black text-slate-800">{new Date(log.date).toLocaleDateString('en-IN', { weekday: 'short', month: 'short' })}</p>
                            <p className="text-[10px] font-bold text-slate-400 uppercase">{log.subject}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-xs font-black text-indigo-600">{log.study}h</p>
                          <p className="text-[10px] font-bold text-rose-500">₹{log.spending}</p>
                        </div>
                      </div>
                      <button onClick={() => deleteEntry(log.id)} className="absolute top-2 right-2 p-1 text-slate-200 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-all">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* ANALYSIS TAB */
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-8 pb-10">
             <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {[
                  { label: '5 AM SUCCESS', val: `${stats.wakeUpSuccess}%`, col: 'text-orange-600' },
                  { label: 'AVG FOCUS', val: `${(logs.reduce((a,c) => a + (c.focus || 0), 0) / (logs.length || 1)).toFixed(1)}/10`, col: 'text-purple-600' },
                  { label: 'HYDRATION', val: (logs.reduce((a,c) => a + (c.water || 0), 0) / (logs.length || 1)).toFixed(1), col: 'text-blue-600' },
                  { label: 'DAYS LOGGED', val: logs.length, col: 'text-emerald-600' }
                ].map((s, i) => (
                  <div key={i} className="bg-white p-6 rounded-3xl border border-slate-200">
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{s.label}</p>
                    <p className={`text-3xl font-black ${s.col}`}>{s.val}</p>
                  </div>
                ))}
             </div>

             <div className="bg-slate-900 rounded-[40px] p-10 text-white relative overflow-hidden">
                <div className="relative z-10 flex flex-col lg:flex-row gap-12 items-center">
                  <div className="flex-1">
                    <h2 className="text-3xl font-black mb-4">Preparation Analytics</h2>
                    <p className="text-slate-400 text-sm mb-8 leading-relaxed">
                      Your current burn rate is <span className="text-white font-bold">₹{(stats.totalSpent / (logs.length || 1)).toFixed(0)}</span> per day.
                      You have logged <span className="text-indigo-400 font-bold">{(logs.reduce((a,c) => a + (c.study || 0), 0)).toFixed(0)} total study hours</span> this month.
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <button onClick={generateAiStrategy} className="px-5 py-3 bg-white/10 hover:bg-white/20 rounded-2xl text-xs font-bold flex items-center gap-2 border border-white/10 transition-all">
                        ✨ Full Prep Audit
                      </button>
                      <button onClick={getFinancialAdvice} className="px-5 py-3 bg-white/10 hover:bg-white/20 rounded-2xl text-xs font-bold flex items-center gap-2 border border-white/10 transition-all">
                        ✨ Budget Analysis
                      </button>
                    </div>
                  </div>
                  <div className="shrink-0">
                    <div className="w-56 h-56 bg-indigo-600/20 rounded-full border-8 border-slate-800 flex flex-col items-center justify-center">
                      <p className="text-[10px] font-bold text-indigo-200">REMAINING</p>
                      <p className="text-3xl font-black text-white">₹{stats.remaining.toLocaleString()}</p>
                    </div>
                  </div>
                </div>
                <div className="absolute top-0 right-0 w-96 h-96 bg-indigo-500/10 blur-[100px] -mr-48 -mt-48 rounded-full"></div>
             </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default App;
