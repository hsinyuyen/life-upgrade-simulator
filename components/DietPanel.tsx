
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { DietData, DietProfile, BodyLog, DietPlan, Recipe, GroceryItem, FoodEntry, SavedFood, DailyNutritionLog, NutritionData, MacroTargets, WorkoutData, RecipeIngredient } from '../types';
import { geminiService } from '../services/geminiService';
import { nutritionService, SearchFoodResult, parseServingGrams } from '../services/nutritionService';
import { FIXED_MEALS } from '../data/fixedMeals';
import { toSolverItem, solveRecipe, type SolverItem } from '../services/recipeSolver';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { localDateStr } from '../utils/date';
import {
  X, ChevronDown, ChevronUp, Minus, Plus, ShoppingCart,
  TrendingUp, Utensils, Sparkles, Loader2, Check,
  Scale, Ruler, Target, Heart, BarChart3, RefreshCw,
  ClipboardList, ChevronRight, Search, ScanBarcode, Star,
  Trash2, Flame, Zap, Camera, ChefHat, Lock, Unlock
} from 'lucide-react';

interface DietPanelProps {
  dietData: DietData;
  onSave: (data: DietData) => void;
  onClose: () => void;
  onNutritionBuff?: () => void; // callback when macro target is hit
  onNutritionDebuff?: () => void; // callback when macro target is exceeded
  workoutData?: WorkoutData;
}

type Tab = 'profile' | 'plan' | 'cook' | 'logs' | 'nutrition';

/** A macro counts as "hit" when it lands within ±5% of its target. */
export const MACRO_TOLERANCE = 0.05;

const toleranceRange = (target: number) => ({
  min: Math.round(target * (1 - MACRO_TOLERANCE)),
  max: Math.round(target * (1 + MACRO_TOLERANCE)),
});

/** Derive the ±5% macro target ranges from a diet plan. Single source of truth. */
const targetsFromPlan = (plan: DietPlan | null): MacroTargets | null => plan ? {
  calories: toleranceRange(plan.totalCalories),
  protein: toleranceRange(plan.totalProtein),
  carbs: toleranceRange(plan.totalCarbs),
  fat: toleranceRange(plan.totalFat),
} : null;

/**
 * Carb-cycling target band. Unlike targetsFromPlan (a symmetric ±5% on every
 * macro), this treats PROTEIN as a floor — hitting or exceeding it still counts
 * as a macro hit (蛋白質多吃不扣分) — while carbs/fat get a wider ±15% window so
 * the high-vs-low-carb day still leaves room to hit. Calories stay tight (±5%)
 * because the whole point of the cycle is a fixed daily total.
 */
const carbCycleTargets = (cal: number, protein: number, carbs: number, fat: number): MacroTargets => ({
  calories: { min: Math.round(cal * 0.95), max: Math.round(cal * 1.05) },
  protein:  { min: protein, max: 9999 },
  carbs:    { min: Math.round(carbs * 0.85), max: Math.round(carbs * 1.15) },
  fat:      { min: Math.round(fat * 0.85), max: Math.round(fat * 1.15) },
});

/** Carb cycling is "on" when the plan carries a rest-day (low-carb) variant. */
const isCarbCycling = (plan: DietPlan | null): boolean => !!plan?.restDayPlan;

/**
 * The single resolver for "what macro band must today hit". Used by both the
 * render display AND the compliance/buff handlers so they never diverge.
 *  · Carb cycling on → day-type band (training=high-carb plan, rest=low-carb
 *    restDayPlan), protein as a floor.
 *  · Off → manual override, else the plan's ±5% band.
 */
const resolveTargets = (
  plan: DietPlan | null,
  manual: MacroTargets | null,
  dayMode: 'training' | 'rest',
): MacroTargets | null => {
  if (plan && isCarbCycling(plan)) {
    const dp = dayMode === 'rest' ? plan.restDayPlan! : plan;
    return carbCycleTargets(dp.totalCalories, dp.totalProtein, dp.totalCarbs, dp.totalFat);
  }
  return manual || targetsFromPlan(plan);
};

/**
 * Grams the saved food's macros actually refer to. Legacy entries have no
 * referenceGrams, so fall back to parsing servingSize ("150g"). Undefined means
 * the food isn't measured in grams at all ("1 serving") and must be scaled by
 * portions instead — assuming 100g unconditionally silently rescaled every
 * saved food that wasn't stored per 100g.
 */
const savedFoodReferenceGrams = (f: SavedFood): number | undefined =>
  f.referenceGrams ?? parseServingGrams(f.servingSize);

/** What the adjust-amount popup is currently editing. */
type AdjustTarget = SearchFoodResult & {
  barcode?: string;
  /** Macros are per portion, not per gram — scale by servings instead. */
  unitBased?: boolean;
};

export const DietPanel: React.FC<DietPanelProps> = ({ dietData, onSave, onClose, onNutritionBuff, onNutritionDebuff, workoutData }) => {
  const [isClosing, setIsClosing] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>('nutrition');

  const handleClose = () => {
    setIsClosing(true);
    setTimeout(onClose, 400);
  };

  const [profile, setProfile] = useState<DietProfile>(dietData.profile || {
    height: 170,
    weight: 70,
    muscleMass: undefined,
    bodyFat: undefined,
    goal: 'recomp',
    preferences: '',
  });
  const [bodyLogs, setBodyLogs] = useState<BodyLog[]>(dietData.bodyLogs || []);
  const [currentPlan, setCurrentPlan] = useState<DietPlan | null>(dietData.currentPlan || null);
  const [isGenerating, setIsGenerating] = useState(false);
  // 碳循環日型。優先用「這個日期已存的選擇」，否則看今天有沒有訓練紀錄自動判斷。
  const todayDateStr = localDateStr();
  /** 今天已經記錄過訓練？用來提醒日型可能選錯（課表沒有星期對應，無法完全自動判斷）。 */
  const loggedWorkoutToday = workoutData?.sessions?.some(s => s.date === todayDateStr) ?? false;
  const [dayMode, setDayMode] = useState<'training' | 'rest'>(
    () => dietData.nutritionData?.dayTypes?.[todayDateStr] ?? 'training'
  );
  /** 記住今天選的日型（存進 Firebase），下次打開不會重置。 */
  const changeDayMode = (mode: 'training' | 'rest') => {
    setDayMode(mode);
    const nd: NutritionData = {
      ...nutritionData,
      dayTypes: { ...(nutritionData.dayTypes ?? {}), [todayDateStr]: mode },
    };
    setNutritionData(nd);
    saveAll(undefined, undefined, undefined, nd);
  };
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<{ analysis: string; suggestedChanges: string[] } | null>(null);
  const [expandedRecipe, setExpandedRecipe] = useState<string | null>(null);

  // COOK tab state
  const [cookIngredients, setCookIngredients] = useState('');
  const [cookMealType, setCookMealType] = useState<string>('lunch');
  const [cookResult, setCookResult] = useState<any>(null);
  const [isCooking, setIsCooking] = useState(false);
  
  // Body log form
  const [logWeight, setLogWeight] = useState('');
  const [logBodyFat, setLogBodyFat] = useState('');
  const [logMuscleMass, setLogMuscleMass] = useState('');
  const [logNotes, setLogNotes] = useState('');

  // Nutrition tracker state
  const [nutritionData, setNutritionData] = useState<NutritionData>(dietData.nutritionData || {
    savedFoods: [],
    dailyLogs: [],
    macroTargets: null,
  });

  // Keep local state in sync with props.dietData.nutritionData. Without this,
  // if the panel mounts before Firebase finishes loading (dietData.nutritionData
  // is undefined), local state stays empty forever — and the next saveAll()
  // would write that emptiness back to Firebase, deleting real data.
  useEffect(() => {
    if (!dietData.nutritionData) return;
    if (dietData.nutritionData === nutritionData) return; // same reference, skip
    // Only adopt the parent's version if it has at least as many logs as ours
    // (avoids a feedback loop: local edit -> onSave -> parent state update ->
    // this effect would otherwise immediately overwrite our just-edited state).
    const parentLogs = dietData.nutritionData.dailyLogs?.length ?? 0;
    const localLogs = nutritionData.dailyLogs?.length ?? 0;
    if (parentLogs >= localLogs) {
      setNutritionData(dietData.nutritionData);
    }
  }, [dietData.nutritionData]);

  // 父層資料載入後（首次 mount 時可能還沒到），採用這個日期已存的日型選擇。
  useEffect(() => {
    const stored = dietData.nutritionData?.dayTypes?.[todayDateStr];
    if (stored && stored !== dayMode) setDayMode(stored);
  }, [dietData.nutritionData?.dayTypes]);

  // Same pattern for bodyLogs — if parent has more (or any), sync to local.
  useEffect(() => {
    if (!dietData.bodyLogs) return;
    if (dietData.bodyLogs === bodyLogs) return;
    const parentLen = dietData.bodyLogs.length;
    const localLen = bodyLogs.length;
    if (parentLen >= localLen) {
      setBodyLogs(dietData.bodyLogs);
    }
  }, [dietData.bodyLogs]);

  // Same for currentPlan — if parent has a plan and local doesn't, adopt parent's.
  useEffect(() => {
    if (!dietData.currentPlan) return;
    if (dietData.currentPlan === currentPlan) return;
    if (!currentPlan) {
      setCurrentPlan(dietData.currentPlan);
    }
  }, [dietData.currentPlan]);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [existingFoodSearchQuery, setExistingFoodSearchQuery] = useState('');
  const [foodSearchQuery, setFoodSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchFoodResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [adjustGramsItem, setAdjustGramsItem] = useState<AdjustTarget | null>(null);
  const [adjustGramsInput, setAdjustGramsInput] = useState('100');
  const [isScanningBarcode, setIsScanningBarcode] = useState(false);
  const [showCameraScan, setShowCameraScan] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const qrCodeScannerRef = useRef<Html5Qrcode | null>(null);
  const [showManualAdd, setShowManualAdd] = useState(false);
  const [showSavedFoods, setShowSavedFoods] = useState(false);
  const [showMacroSettings, setShowMacroSettings] = useState(false);
  // 食譜計算機：從食物庫挑食材的選擇器
  const [showIngredientPicker, setShowIngredientPicker] = useState(false);
  const [ingredientSearch, setIngredientSearch] = useState('');
  const [showNutritionHistory, setShowNutritionHistory] = useState(false);
  const [showAIPhotoAdd, setShowAIPhotoAdd] = useState(false);
  const [aiPhotoData, setAIPhotoData] = useState<{ image: string | null; name: string; source: 'restaurant' | 'homemade' }>({ image: null, name: '', source: 'homemade' });
  const [isAIAnalyzing, setIsAIAnalyzing] = useState(false);
  const aiPhotoInputRef = useRef<HTMLInputElement>(null);
  const [manualFood, setManualFood] = useState({ name: '', calories: '', protein: '', carbs: '', fat: '', servingSize: '1 serving' });
  const defaultMacroForm = (): MacroTargets => {
    if (nutritionData.macroTargets) return nutritionData.macroTargets;
    return targetsFromPlan(currentPlan)
      ?? { calories: { min: 1900, max: 2100 }, protein: { min: 143, max: 158 }, carbs: { min: 214, max: 236 }, fat: { min: 62, max: 68 } };
  };
  const [macroForm, setMacroForm] = useState<MacroTargets>(defaultMacroForm());

  const getTodayStr = () => localDateStr();
  
  const getTodayLog = (): DailyNutritionLog => {
    const today = getTodayStr();
    const existing = nutritionData.dailyLogs.find(l => l.date === today);
    if (existing) return existing;
    return { date: today, entries: [], totalCalories: 0, totalProtein: 0, totalCarbs: 0, totalFat: 0, macroHit: false };
  };

  const saveAll = (p?: DietProfile | null, logs?: BodyLog[], plan?: DietPlan | null, nutData?: NutritionData) => {
    const finalNut = nutData || nutritionData;
    const finalBodyLogs = logs || bodyLogs;
    const finalPlan = plan !== undefined ? plan : currentPlan;

    // Stale-state protection — refuse to overwrite parent's real data with empty local state.
    // (Same chain of defense applied for nutritionData.dailyLogs originally; bodyLogs and
    //  currentPlan need the same protection or stale local init can wipe them.)
    const localDailyLogs = finalNut?.dailyLogs?.length ?? 0;
    const parentDailyLogs = dietData.nutritionData?.dailyLogs?.length ?? 0;
    if (localDailyLogs === 0 && parentDailyLogs > 0) {
      console.warn(`DietPanel.saveAll blocked: refusing to overwrite parent's ${parentDailyLogs} dailyLogs with empty local state.`);
      return;
    }
    const localBodyLogs = finalBodyLogs?.length ?? 0;
    const parentBodyLogs = dietData.bodyLogs?.length ?? 0;
    if (localBodyLogs === 0 && parentBodyLogs > 0) {
      console.warn(`DietPanel.saveAll blocked: refusing to overwrite parent's ${parentBodyLogs} bodyLogs with empty local state.`);
      return;
    }
    if (finalPlan === null && dietData.currentPlan != null) {
      console.warn(`DietPanel.saveAll blocked: refusing to overwrite parent's currentPlan with null.`);
      return;
    }

    onSave({
      profile: p !== undefined ? p : profile,
      bodyLogs: finalBodyLogs,
      currentPlan: finalPlan,
      planHistory: dietData.planHistory || [],
      nutritionData: finalNut,
    });
  };

  // Check if today's macros are within target range
  const checkMacroHit = (log: DailyNutritionLog, targets: MacroTargets | null): boolean => {
    if (!targets) return false;
    return (
      log.totalCalories >= targets.calories.min && log.totalCalories <= targets.calories.max &&
      log.totalProtein >= targets.protein.min && log.totalProtein <= targets.protein.max &&
      log.totalCarbs >= targets.carbs.min && log.totalCarbs <= targets.carbs.max &&
      log.totalFat >= targets.fat.min && log.totalFat <= targets.fat.max
    );
  };

  // Check if any macro exceeds the max range
  const checkMacroExceeded = (log: DailyNutritionLog, targets: MacroTargets | null): boolean => {
    if (!targets) return false;
    return (
      log.totalCalories > targets.calories.max ||
      log.totalProtein > targets.protein.max ||
      log.totalCarbs > targets.carbs.max ||
      log.totalFat > targets.fat.max
    );
  };

  // Add food entry to today's log
  const addFoodEntry = (entry: Omit<FoodEntry, 'id' | 'timestamp'>, saveToSaved: boolean = false) => {
    const fullEntry: FoodEntry = {
      ...entry,
      id: Math.random().toString(36).substr(2, 9),
      timestamp: Date.now(),
    };

    const today = getTodayStr();
    const newLogs = [...nutritionData.dailyLogs];
    let todayIdx = newLogs.findIndex(l => l.date === today);
    
    if (todayIdx === -1) {
      newLogs.unshift({ date: today, entries: [], totalCalories: 0, totalProtein: 0, totalCarbs: 0, totalFat: 0, macroHit: false });
      todayIdx = 0;
    }

    const todayLog = { ...newLogs[todayIdx] };
    todayLog.entries = [...todayLog.entries, fullEntry];
    todayLog.totalCalories = todayLog.entries.reduce((s, e) => s + Math.round(e.calories * e.servings), 0);
    todayLog.totalProtein = todayLog.entries.reduce((s, e) => s + Math.round(e.protein * e.servings), 0);
    todayLog.totalCarbs = todayLog.entries.reduce((s, e) => s + Math.round(e.carbs * e.servings), 0);
    todayLog.totalFat = todayLog.entries.reduce((s, e) => s + Math.round(e.fat * e.servings), 0);
    
    const wasHit = todayLog.macroHit;
    const effectiveTargets = resolveTargets(currentPlan, nutritionData.macroTargets, dayMode);
    todayLog.macroHit = checkMacroHit(todayLog, effectiveTargets);
    newLogs[todayIdx] = todayLog;

    let newSaved = [...nutritionData.savedFoods];
    if (saveToSaved) {
      const existingIdx = newSaved.findIndex(f => f.name.toLowerCase() === entry.name.toLowerCase());
      // Record the gram basis these macros belong to, so re-adding this food
      // later scales from its real amount instead of assuming 100g.
      // (Firestore rejects undefined, so only spread the key when we have one.)
      const refGrams = parseServingGrams(entry.servingSize);
      if (existingIdx === -1) {
        newSaved.push({
          id: Math.random().toString(36).substr(2, 9),
          name: entry.name,
          calories: entry.calories,
          protein: entry.protein,
          carbs: entry.carbs,
          fat: entry.fat,
          servingSize: entry.servingSize || '1 serving',
          ...(refGrams ? { referenceGrams: refGrams } : {}),
          ...(entry.barcode ? { barcode: entry.barcode } : {}),
          timesUsed: 1,
          createdAt: Date.now(),
        });
      } else {
        const prev = newSaved[existingIdx];
        // Backfill referenceGrams on legacy entries saved before the field existed.
        const known = prev.referenceGrams ?? parseServingGrams(prev.servingSize);
        newSaved[existingIdx] = {
          ...prev,
          timesUsed: prev.timesUsed + 1,
          ...(known ? { referenceGrams: known } : {}),
        };
      }
    }

    const newNutData: NutritionData = { ...nutritionData, dailyLogs: newLogs, savedFoods: newSaved };
    setNutritionData(newNutData);
    saveAll(undefined, undefined, undefined, newNutData);

    // If macros just hit, trigger buff callback
    if (!wasHit && todayLog.macroHit && onNutritionBuff) {
      onNutritionBuff();
    }

    // If macros were hit but now exceeded, cancel buff and add debuff
    if (wasHit && !todayLog.macroHit && checkMacroExceeded(todayLog, effectiveTargets) && onNutritionDebuff) {
      onNutritionDebuff();
    }
  };

  // Remove food entry from today
  const removeFoodEntry = (entryId: string) => {
    const today = getTodayStr();
    const newLogs = [...nutritionData.dailyLogs];
    const todayIdx = newLogs.findIndex(l => l.date === today);
    if (todayIdx === -1) return;

    const todayLog = { ...newLogs[todayIdx] };
    const wasHit = todayLog.macroHit;
    todayLog.entries = todayLog.entries.filter(e => e.id !== entryId);
    todayLog.totalCalories = todayLog.entries.reduce((s, e) => s + Math.round(e.calories * e.servings), 0);
    todayLog.totalProtein = todayLog.entries.reduce((s, e) => s + Math.round(e.protein * e.servings), 0);
    todayLog.totalCarbs = todayLog.entries.reduce((s, e) => s + Math.round(e.carbs * e.servings), 0);
    todayLog.totalFat = todayLog.entries.reduce((s, e) => s + Math.round(e.fat * e.servings), 0);
    const effectiveTargets2 = resolveTargets(currentPlan, nutritionData.macroTargets, dayMode);
    todayLog.macroHit = checkMacroHit(todayLog, effectiveTargets2);
    newLogs[todayIdx] = todayLog;

    const newNutData = { ...nutritionData, dailyLogs: newLogs };
    setNutritionData(newNutData);
    saveAll(undefined, undefined, undefined, newNutData);

    // If removing food brought macros back into range after exceed, re-trigger buff
    if (!wasHit && todayLog.macroHit && onNutritionBuff) {
      onNutritionBuff();
    }
  };

  // Look up a barcode and open the amount popup. The macros come back per 100g,
  // so pre-fill the package's declared serving when the product states one
  // rather than silently logging a flat 100g.
  const lookupBarcodeByCode = async (code: string) => {
    setIsScanningBarcode(true);
    try {
      const result = await nutritionService.lookupBarcode(code);
      if (result.found) {
        openAdjustGrams(
          {
            name: result.name,
            calories: result.calories,
            protein: result.protein,
            carbs: result.carbs,
            fat: result.fat,
            servingSize: result.servingSize,
            referenceGrams: result.referenceGrams || 100,
            barcode: result.barcode,
          },
          result.servingGrams,
        );
        setBarcodeInput('');
      } else {
        alert(`Barcode ${code} not found in the food database. Try searching by product name instead.`);
      }
    } finally {
      setIsScanningBarcode(false);
    }
  };

  const handleBarcodeLookup = () => {
    const code = barcodeInput.trim();
    if (code) void lookupBarcodeByCode(code);
  };

  // Start/stop camera barcode scanner
  const startCameraScan = () => {
    setCameraError(null);
    setShowCameraScan(true);
  };
  const stopCameraScan = async () => {
    const scanner = qrCodeScannerRef.current;
    qrCodeScannerRef.current = null;
    if (scanner) {
      try {
        if (typeof scanner.isScanning === 'function' && scanner.isScanning()) {
          await scanner.stop();
        }
      } catch (_) {}
      try {
        scanner.clear?.();
      } catch (_) {}
    }
    setShowCameraScan(false);
    setCameraError(null);
  };

  useEffect(() => {
    if (!showCameraScan) return;
    const el = document.getElementById('barcode-scanner-root');
    if (!el) return;
    // Restricting the decoder to 1D product barcodes (plus QR) makes each frame
    // far cheaper than trying every format, so more frames actually get decoded.
    const scanner = new Html5Qrcode('barcode-scanner-root', {
      formatsToSupport: [
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E,
        Html5QrcodeSupportedFormats.UPC_EAN_EXTENSION,
        Html5QrcodeSupportedFormats.CODE_128,
        Html5QrcodeSupportedFormats.CODE_39,
        Html5QrcodeSupportedFormats.ITF,
        Html5QrcodeSupportedFormats.QR_CODE,
      ],
      // Native BarcodeDetector where available (Android Chrome) — dramatically
      // better at 1D barcodes than the bundled ZXing fallback.
      useBarCodeDetectorIfSupported: true,
      experimentalFeatures: { useBarCodeDetectorIfSupported: true },
      verbose: false,
    });
    qrCodeScannerRef.current = scanner;
    const config = {
      fps: 15,
      // A product barcode is wide and short. The old 250x150 box with a 1:1
      // aspect ratio cropped the camera to a square and cut off the ends of
      // most barcodes, which is why scans kept failing.
      qrbox: (viewW: number, viewH: number) => ({
        width: Math.floor(viewW * 0.92),
        height: Math.floor(Math.min(viewH * 0.5, viewW * 0.45)),
      }),
      // Ask for a high-res stream with continuous autofocus; the default
      // resolution is often too low to resolve thin barcode bars.
      videoConstraints: {
        facingMode: 'environment',
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        // focusMode isn't in the TS DOM lib yet but is honoured by mobile Chrome.
        advanced: [{ focusMode: 'continuous' } as any],
      } as MediaTrackConstraints,
    };
    scanner.start(
      { facingMode: 'environment' },
      config,
      (decodedText) => {
        scanner.stop().then(() => {
          qrCodeScannerRef.current = null;
          setShowCameraScan(false);
          setCameraError(null);
          lookupBarcodeByCode(decodedText);
        }).catch(() => {});
      },
      () => {}
    ).catch((err: Error) => {
      const msg = !navigator.mediaDevices?.getUserMedia
        ? 'Camera not supported in this browser.'
        : location.protocol !== 'https:' && !/localhost|127\.0\.0\.1/.test(location.hostname)
          ? 'Camera requires HTTPS (or use localhost).'
          : err.name === 'NotAllowedError'
            ? 'Camera permission denied.'
            : err.name === 'NotFoundError'
              ? 'No camera found.'
              : 'Could not start camera.';
      setCameraError(msg);
    });
    return () => {
      if (qrCodeScannerRef.current?.isScanning()) {
        qrCodeScannerRef.current.stop().catch(() => {});
        qrCodeScannerRef.current.clear();
      }
      qrCodeScannerRef.current = null;
    };
  }, [showCameraScan]);

  // Food search via AI
  const handleFoodSearch = async () => {
    if (!foodSearchQuery.trim()) return;
    setIsSearching(true);
    try {
      const results = await nutritionService.searchFood(foodSearchQuery);
      setSearchResults(results);
    } finally {
      setIsSearching(false);
    }
  };

  // Open adjust-amount popup (API search result, saved food, or barcode hit)
  const openAdjustGrams = (item: AdjustTarget, defaultAmount?: number) => {
    setAdjustGramsItem(item);
    setAdjustGramsInput(String(defaultAmount ?? (item.unitBased ? 1 : (item.referenceGrams || 100))));
  };
  const closeAdjustGrams = () => {
    setAdjustGramsItem(null);
    setAdjustGramsInput('100');
  };
  /** Base amount + entered amount for the popup, in grams or in portions. */
  const adjustAmounts = (item: AdjustTarget, raw: string) => {
    const base = item.unitBased ? 1 : (item.referenceGrams || 100);
    const parsed = parseFloat(raw);
    const entered = item.unitBased
      ? Math.max(0.25, Number.isFinite(parsed) ? parsed : 1)
      : Math.max(1, Math.round(Number.isFinite(parsed) ? parsed : base));
    return { base, entered, mult: entered / base };
  };
  // Add from the popup with the chosen amount
  const addFromSearchWithGrams = () => {
    if (!adjustGramsItem) return;
    const item = adjustGramsItem;
    const { entered, mult } = adjustAmounts(item, adjustGramsInput);
    // Gram-based foods fold the scale into the macros and record the real gram
    // basis in servingSize, so re-adding them later scales from the right base.
    // Portion-based foods keep per-portion macros and use the servings field.
    addFoodEntry({
      name: item.name,
      calories: item.unitBased ? item.calories : Math.round(item.calories * mult * 10) / 10,
      protein: item.unitBased ? item.protein : Math.round(item.protein * mult * 10) / 10,
      carbs: item.unitBased ? item.carbs : Math.round(item.carbs * mult * 10) / 10,
      fat: item.unitBased ? item.fat : Math.round(item.fat * mult * 10) / 10,
      servings: item.unitBased ? entered : 1,
      servingSize: item.unitBased ? (item.servingSize || '1 serving') : `${entered}g`,
      source: item.barcode ? 'barcode' : 'search',
      barcode: item.barcode,
    }, true);
    setSearchResults([]);
    setFoodSearchQuery('');
    setExistingFoodSearchQuery('');
    closeAdjustGrams();
  };

  // Add manual food
  const handleManualAdd = () => {
    if (!manualFood.name || !manualFood.calories) return;
    addFoodEntry({
      name: manualFood.name,
      calories: parseFloat(manualFood.calories),
      protein: parseFloat(manualFood.protein) || 0,
      carbs: parseFloat(manualFood.carbs) || 0,
      fat: parseFloat(manualFood.fat) || 0,
      servings: 1,
      servingSize: manualFood.servingSize,
      source: 'manual',
    }, true);
    setManualFood({ name: '', calories: '', protein: '', carbs: '', fat: '', servingSize: '1 serving' });
    setShowManualAdd(false);
  };

  // Add from saved foods — scale from the amount the food was actually saved at
  const addFromSaved = (saved: SavedFood) => {
    const grams = savedFoodReferenceGrams(saved);
    openAdjustGrams({
      name: saved.name,
      calories: saved.calories,
      protein: saved.protein,
      carbs: saved.carbs,
      fat: saved.fat,
      servingSize: saved.servingSize,
      referenceGrams: grams ?? 100,
      unitBased: grams === undefined,
      barcode: saved.barcode,
    });
  };

  // Add a copy of a today's entry (re-log same food)
  const addCopyOfEntry = (entry: FoodEntry) => {
    addFoodEntry({
      name: entry.name,
      calories: entry.calories,
      protein: entry.protein,
      carbs: entry.carbs,
      fat: entry.fat,
      servings: entry.servings,
      servingSize: entry.servingSize || '1 serving',
      source: 'saved',
    }, false);
  };

  // AI Photo Analysis
  const handleAIPhotoAnalysis = async () => {
    if (!aiPhotoData.image) return;
    setIsAIAnalyzing(true);
    try {
      const result = await nutritionService.analyzeFoodImage(aiPhotoData.image, aiPhotoData.name, aiPhotoData.source);
      if (result) {
        addFoodEntry({
          name: result.name,
          calories: result.calories,
          protein: result.protein,
          carbs: result.carbs,
          fat: result.fat,
          servings: 1,
          servingSize: result.servingSize,
          source: 'search',
        }, true);
        setShowAIPhotoAdd(false);
        setAIPhotoData({ image: null, name: '', source: 'homemade' });
      } else {
        alert('AI analysis failed. Please try again or add manually.');
      }
    } catch (err) {
      console.error("AI Photo analysis error:", err);
      alert('Error analyzing image.');
    } finally {
      setIsAIAnalyzing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setAIPhotoData(prev => ({ ...prev, image: reader.result as string }));
      };
      reader.readAsDataURL(file);
    }
  };

  // Filter saved foods and today's entries for "existing food" search
  const existingSearchFiltered = (() => {
    const q = existingFoodSearchQuery.trim().toLowerCase();
    if (!q) return { saved: [], today: [] };
    const todayLog = getTodayLog();
    return {
      saved: nutritionData.savedFoods.filter(f => f.name.toLowerCase().includes(q)),
      today: todayLog.entries.filter(e => e.name.toLowerCase().includes(q)),
    };
  })();

  // Delete saved food
  const deleteSavedFood = (id: string) => {
    const newSaved = nutritionData.savedFoods.filter(f => f.id !== id);
    // Drop it from the recipe too — a ref to a deleted food would otherwise
    // linger in storage forever as a dangling entry.
    const newRefs = (nutritionData.recipeIngredients ?? []).filter(r => r.savedFoodId !== id);
    const newNutData = { ...nutritionData, savedFoods: newSaved, recipeIngredients: newRefs };
    setNutritionData(newNutData);
    saveAll(undefined, undefined, undefined, newNutData);
  };

  // Save macro targets
  const handleSaveMacros = () => {
    const newNutData = { ...nutritionData, macroTargets: macroForm };
    setNutritionData(newNutData);
    saveAll(undefined, undefined, undefined, newNutData);
    setShowMacroSettings(false);
  };

  // Drop the manual override so targets track the plan at ±5% again. Needed for
  // anyone whose saved targets were prefilled from the old per-macro tolerances.
  const handleResyncMacrosFromPlan = () => {
    const newNutData = { ...nutritionData, macroTargets: null };
    setNutritionData(newNutData);
    saveAll(undefined, undefined, undefined, newNutData);
    setMacroForm(targetsFromPlan(currentPlan) ?? macroForm);
    setShowMacroSettings(false);
  };

  // Generate diet plan
  const handleGeneratePlan = async () => {
    setIsGenerating(true);
    try {
      const plan = await geminiService.generateDietPlan(profile, workoutData);
      if (plan) {
        setCurrentPlan(plan);
        setActiveTab('plan');
        const newHistory = currentPlan 
          ? [...(dietData.planHistory || []), currentPlan]
          : (dietData.planHistory || []);
        onSave({
          profile,
          bodyLogs,
          currentPlan: plan,
          planHistory: newHistory,
          // 一定要帶上 nutritionData：漏掉會讓 App 的 dietData 失去所有飲食
          // 紀錄，之後整個 session 的同步都被防呆守衛擋下（包括訓練存檔）。
          nutritionData,
        });
      }
    } catch (err) {
      console.error("Plan generation error:", err);
    } finally {
      setIsGenerating(false);
    }
  };

  // Analyze progress
  const handleAnalyze = async () => {
    if (!profile) return;
    setIsAnalyzing(true);
    setAnalysisResult(null);
    try {
      const result = await geminiService.analyzeDietProgress(profile, bodyLogs, currentPlan);
      setAnalysisResult({ analysis: result.analysis, suggestedChanges: result.suggestedChanges });
      if (result.newPlan) {
        const newHistory = currentPlan 
          ? [...(dietData.planHistory || []), currentPlan]
          : (dietData.planHistory || []);
        setCurrentPlan(result.newPlan);
        onSave({
          profile,
          bodyLogs,
          currentPlan: result.newPlan,
          planHistory: newHistory,
          nutritionData,
        });
      }
    } catch (err) {
      console.error("Analysis error:", err);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Add body log
  const handleAddLog = () => {
    if (!logWeight) return;
    const newLog: BodyLog = {
      id: Math.random().toString(36).substr(2, 9),
      date: localDateStr(),
      weight: parseFloat(logWeight),
      bodyFat: logBodyFat ? parseFloat(logBodyFat) : undefined,
      muscleMass: logMuscleMass ? parseFloat(logMuscleMass) : undefined,
      notes: logNotes || undefined,
    };
    const newLogs = [newLog, ...bodyLogs];
    setBodyLogs(newLogs);
    setLogWeight('');
    setLogBodyFat('');
    setLogMuscleMass('');
    setLogNotes('');
    saveAll(undefined, newLogs, undefined);
  };

  // Adjust recipe servings — respects dayMode (training vs rest)
  const adjustServings = (recipeId: string, delta: number) => {
    if (!currentPlan) return;
    const updateRecipes = (recipes: Recipe[]) => recipes.map(r => {
      if (r.id === recipeId) {
        const current = r.adjustedServings || r.servings;
        const newServings = Math.max(0.5, current + delta);
        return { ...r, adjustedServings: newServings };
      }
      return r;
    });

    let newPlan: DietPlan;
    if (dayMode === 'rest' && currentPlan.restDayPlan) {
      newPlan = {
        ...currentPlan,
        restDayPlan: { ...currentPlan.restDayPlan, recipes: updateRecipes(currentPlan.restDayPlan.recipes ?? []) },
      };
    } else {
      newPlan = { ...currentPlan, recipes: updateRecipes(currentPlan.recipes ?? []) };
    }
    setCurrentPlan(newPlan);
    saveAll(undefined, undefined, newPlan);
  };

  // Toggle grocery checked
  const handleGenerateRecipe = async () => {
    if (!cookIngredients.trim()) return;
    setIsCooking(true);
    setCookResult(null);
    try {
      const targets = currentPlan ? {
        calories: currentPlan.totalCalories || 2000,
        protein: currentPlan.totalProtein || 150,
        carbs: currentPlan.totalCarbs || 200,
        fat: currentPlan.totalFat || 60,
      } : { calories: 2000, protein: 150, carbs: 200, fat: 60 };
      const result = await geminiService.generateRecipeFromIngredients(cookIngredients, cookMealType, targets);
      setCookResult(result);
    } catch (err) {
      console.error('Recipe generation failed:', err);
    } finally {
      setIsCooking(false);
    }
  };

  const toggleGrocery = (idx: number) => {
    if (!currentPlan) return;
    const newList = (currentPlan.groceryList ?? []).map((item, i) => 
      i === idx ? { ...item, checked: !item.checked } : item
    );
    const newPlan = { ...currentPlan, groceryList: newList };
    setCurrentPlan(newPlan);
    saveAll(undefined, undefined, newPlan);
  };

  const goalLabels = { bulk: 'BULK', cut: 'CUT', recomp: 'RECOMP' };
  const goalColors = { bulk: 'text-blue-400', cut: 'text-red-400', recomp: 'text-purple-400' };
  const goalBg = { bulk: 'bg-blue-500/20 border-blue-500/30', cut: 'bg-red-500/20 border-red-500/30', recomp: 'bg-purple-500/20 border-purple-500/30' };

  const todayLog = getTodayLog();

  // Macro targets resolution:
  //  · Carb-cycling ON (plan has a restDayPlan): targets follow the selected
  //    day-type — training day uses the high-carb plan totals, rest day uses
  //    the low-carb restDayPlan totals. Protein is a floor (multiple 多吃不扣分).
  //    A manual override is intentionally bypassed here so the two day-types
  //    stay distinct.
  //  · Carb-cycling OFF: original behaviour — manual override, else plan ±5%.
  const carbCycling = isCarbCycling(currentPlan);
  const restActive = carbCycling && dayMode === 'rest';
  const targets: MacroTargets | null = resolveTargets(currentPlan, nutritionData.macroTargets, dayMode);

  // ── Fixed-meal recipe: scale the two daily meals to today's macro point target
  //    (day-type aware). Point target = the plan totals for carb cycling, else the
  //    band midpoints (protein uses its floor). ───────────────────────────────
  const dayPlanForMeals = restActive ? currentPlan?.restDayPlan : currentPlan;
  const mealPointTarget =
    carbCycling && dayPlanForMeals
      ? { cal: dayPlanForMeals.totalCalories, p: dayPlanForMeals.totalProtein, c: dayPlanForMeals.totalCarbs, f: dayPlanForMeals.totalFat }
      : targets
        ? { cal: (targets.calories.min + targets.calories.max) / 2, p: targets.protein.min, c: (targets.carbs.min + targets.carbs.max) / 2, f: (targets.fat.min + targets.fat.max) / 2 }
        : null;
  // 從食物庫取出被選入食譜的食材，轉成求解項目。
  const solverItems: SolverItem[] = useMemo(() => {
    const refs = nutritionData.recipeIngredients ?? [];
    return refs
      .map(r => {
        const food = nutritionData.savedFoods.find(sf => sf.id === r.savedFoodId);
        return food ? toSolverItem(food, r.baseAmount, r.locked) : null;
      })
      .filter((x): x is SolverItem => x !== null);
  }, [nutritionData.recipeIngredients, nutritionData.savedFoods]);

  // 求解較重（座標下降），只在食材或當日目標改變時重算。
  const targetKey = mealPointTarget
    ? `${mealPointTarget.cal}|${mealPointTarget.p}|${mealPointTarget.c}|${mealPointTarget.f}`
    : '';
  const solvedRecipe = useMemo(
    () => (mealPointTarget && solverItems.length > 0) ? solveRecipe(solverItems, mealPointTarget) : null,
    [solverItems, targetKey]
  );

  const persistRecipe = (refs: RecipeIngredient[], foods?: SavedFood[]) => {
    const nd: NutritionData = {
      ...nutritionData,
      recipeIngredients: refs,
      ...(foods ? { savedFoods: foods } : {}),
    };
    setNutritionData(nd);
    saveAll(undefined, undefined, undefined, nd);
  };

  const addRecipeIngredient = (food: SavedFood) => {
    const refs = nutritionData.recipeIngredients ?? [];
    if (refs.some(r => r.savedFoodId === food.id)) return;
    persistRecipe([...refs, { savedFoodId: food.id, baseAmount: toSolverItem(food).base }]);
  };

  const removeRecipeIngredient = (id: string) => {
    persistRecipe((nutritionData.recipeIngredients ?? []).filter(r => r.savedFoodId !== id));
  };

  /**
   * 切換鎖定。上鎖時把份量固定在「目前解出的量」，之後求解器不再動它，
   * 改由其餘食材去補足當日目標；解鎖則恢復自由縮放。
   */
  const toggleRecipeLock = (id: string, solvedAmount: number) => {
    persistRecipe((nutritionData.recipeIngredients ?? []).map(r =>
      r.savedFoodId === id
        ? (r.locked
            ? { savedFoodId: r.savedFoodId, baseAmount: r.baseAmount }
            : { ...r, locked: true, baseAmount: solvedAmount > 0 ? solvedAmount : r.baseAmount })
        : r
    ));
  };

  /**
   * 一鍵把解出來的食譜記進今天的紀錄。帶 fromRecipe 標記，所以重複按只會
   * 「取代」上一次記錄的食譜（改完份量再按一次即可更新），不會重複累加。
   */
  const logRecipeToday = () => {
    if (!solvedRecipe) return;
    const entries: FoodEntry[] = [];
    solvedRecipe.items.forEach((it, i) => {
      const amt = solvedRecipe.amounts[i];
      if (!amt || amt <= 0) return;
      entries.push({
        id: Math.random().toString(36).substr(2, 9),
        timestamp: Date.now(),
        name: it.name,
        calories: Math.round(it.perUnit.cal * amt),
        protein: Math.round(it.perUnit.p * amt),
        carbs: Math.round(it.perUnit.c * amt),
        fat: Math.round(it.perUnit.f * amt),
        servings: 1,
        servingSize: `${amt}${it.unit}`,
        source: 'saved',
        fromRecipe: true,
      });
    });
    if (entries.length === 0) return;

    const today = getTodayStr();
    const newLogs = [...nutritionData.dailyLogs];
    let idx = newLogs.findIndex(l => l.date === today);
    if (idx === -1) {
      newLogs.unshift({ date: today, entries: [], totalCalories: 0, totalProtein: 0, totalCarbs: 0, totalFat: 0, macroHit: false });
      idx = 0;
    }
    const log = { ...newLogs[idx] };
    const manualEntries = log.entries.filter(e => !e.fromRecipe);
    const replaced = log.entries.length - manualEntries.length;
    if (replaced > 0 && !window.confirm(`今天已記錄過食譜（${replaced} 項）。要用目前的份量取代嗎？
（手動記錄的食物會保留）`)) return;

    log.entries = [...manualEntries, ...entries];
    log.totalCalories = log.entries.reduce((s2, e) => s2 + Math.round(e.calories * e.servings), 0);
    log.totalProtein = log.entries.reduce((s2, e) => s2 + Math.round(e.protein * e.servings), 0);
    log.totalCarbs = log.entries.reduce((s2, e) => s2 + Math.round(e.carbs * e.servings), 0);
    log.totalFat = log.entries.reduce((s2, e) => s2 + Math.round(e.fat * e.servings), 0);

    const wasHit = newLogs[idx].macroHit;
    const effTargets = resolveTargets(currentPlan, nutritionData.macroTargets, dayMode);
    log.macroHit = checkMacroHit(log, effTargets);
    newLogs[idx] = log;

    const nd: NutritionData = { ...nutritionData, dailyLogs: newLogs };
    setNutritionData(nd);
    saveAll(undefined, undefined, undefined, nd);

    if (!wasHit && log.macroHit && onNutritionBuff) onNutritionBuff();
    if (wasHit && !log.macroHit && checkMacroExceeded(log, effTargets) && onNutritionDebuff) onNutritionDebuff();
  };

  /** 直接輸入鎖定份量。 */
  const setLockedAmount = (id: string, amount: number) => {
    if (!Number.isFinite(amount) || amount < 0) return;
    persistRecipe((nutritionData.recipeIngredients ?? []).map(r =>
      r.savedFoodId === id ? { ...r, locked: true, baseAmount: amount } : r
    ));
  };

  /**
   * 一鍵把固定兩餐的食材建進食物庫並選入食譜。依名稱去重（花生醬在兩餐都有），
   * 已存在的食材沿用食物庫既有那筆，不重複建立。
   */
  const seedRecipeFromFixedMeals = () => {
    const foods = [...nutritionData.savedFoods];
    const refs = [...(nutritionData.recipeIngredients ?? [])];
    for (const meal of FIXED_MEALS) {
      for (const ing of meal.ingredients) {
        let existing = foods.find(f => f.name === ing.name);
        if (!existing) {
          existing = {
            id: `sf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: ing.name,
            calories: ing.kcal100, protein: ing.p100, carbs: ing.c100, fat: ing.f100,
            servingSize: '100g', referenceGrams: 100,
            timesUsed: 0, createdAt: Date.now(),
          };
          foods.push(existing);
        }
        if (!refs.some(r => r.savedFoodId === existing!.id)) {
          refs.push({ savedFoodId: existing.id, baseAmount: ing.grams });
        }
      }
    }
    persistRecipe(refs, foods);
  };

  // PROFILE / PLAN / COOK 目前用不到，僅從分頁列隱藏（內容與資料保留，
  // 之後要恢復把它們加回這個陣列即可）。
  const tabs: { key: Tab; label: string; icon: React.ReactNode }[] = [
    { key: 'nutrition', label: 'MACROS', icon: <Flame size={14} /> },
    { key: 'logs', label: 'BODY LOG', icon: <BarChart3 size={14} /> },
  ];

  return (
    <div className={`fixed inset-0 bg-black/90 backdrop-blur-md z-[600] flex flex-col ${isClosing ? 'tv-screen-off' : 'tv-screen-on'}`} style={{ filter: 'brightness(1.15)', paddingTop: 'max(env(safe-area-inset-top), 48px)' }}>
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-white/10">
        <div className="flex items-center gap-2">
          <Heart size={22} className="text-emerald-400" />
          <h2 className="font-game text-xl text-white">DIET PANEL</h2>
        </div>
        <button onClick={handleClose} className="text-slate-500 hover:text-white transition-colors">
          <X size={24} />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-white/10">
        {tabs.map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex-1 py-3 flex items-center justify-center gap-1.5 text-xs font-game tracking-wider transition-all ${
              activeTab === tab.key 
                ? 'text-emerald-400 border-b-2 border-emerald-400 bg-emerald-500/5' 
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        
        {/* ===== PROFILE TAB ===== */}
        {activeTab === 'profile' && (
          <div className="space-y-4">
            <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-4 space-y-4">
              <h3 className="font-game text-base text-emerald-400">BODY STATS</h3>
              
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400 uppercase font-bold block mb-1">Height (cm)</label>
                  <div className="flex items-center gap-2 bg-slate-950 border border-white/10 rounded-xl px-3 py-2">
                    <Ruler size={14} className="text-slate-500" />
                    <input
                      type="number"
                      value={profile.height}
                      onChange={(e) => setProfile({ ...profile, height: parseFloat(e.target.value) || 0 })}
                      className="flex-1 bg-transparent text-white text-sm focus:outline-none w-full"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-slate-400 uppercase font-bold block mb-1">Weight (kg)</label>
                  <div className="flex items-center gap-2 bg-slate-950 border border-white/10 rounded-xl px-3 py-2">
                    <Scale size={14} className="text-slate-500" />
                    <input
                      type="number"
                      value={profile.weight}
                      onChange={(e) => setProfile({ ...profile, weight: parseFloat(e.target.value) || 0 })}
                      className="flex-1 bg-transparent text-white text-sm focus:outline-none w-full"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-slate-400 uppercase font-bold block mb-1">Muscle Mass (kg)</label>
                  <input
                    type="number"
                    value={profile.muscleMass || ''}
                    onChange={(e) => setProfile({ ...profile, muscleMass: e.target.value ? parseFloat(e.target.value) : undefined })}
                    placeholder="Optional"
                    className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 ring-emerald-500/50 placeholder:text-slate-500"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400 uppercase font-bold block mb-1">Body Fat (%)</label>
                  <input
                    type="number"
                    value={profile.bodyFat || ''}
                    onChange={(e) => setProfile({ ...profile, bodyFat: e.target.value ? parseFloat(e.target.value) : undefined })}
                    placeholder="Optional"
                    className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 ring-emerald-500/50 placeholder:text-slate-500"
                  />
                </div>
              </div>
            </div>

            {/* Goal Selection */}
            <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-4 space-y-3">
              <h3 className="font-game text-base text-emerald-400">GOAL</h3>
              <div className="flex gap-2">
                {(['bulk', 'cut', 'recomp'] as const).map(g => (
                  <button
                    key={g}
                    onClick={() => setProfile({ ...profile, goal: g })}
                    className={`flex-1 py-3 rounded-xl font-game text-sm border transition-all ${
                      profile.goal === g 
                        ? `${goalBg[g]} ${goalColors[g]} shadow-lg` 
                        : 'bg-slate-950 border-white/10 text-slate-500 hover:text-white'
                    }`}
                  >
                    {goalLabels[g]}
                  </button>
                ))}
              </div>
            </div>

            {/* Diet Preferences */}
            <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-4 space-y-3">
              <h3 className="font-game text-base text-emerald-400">DIET PREFERENCES</h3>
              <textarea
                value={profile.preferences}
                onChange={(e) => setProfile({ ...profile, preferences: e.target.value })}
                placeholder="e.g. vegetarian, no dairy, high protein, low carb, keto, halal..."
                className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:ring-1 ring-emerald-500/50 resize-none h-20 placeholder:text-slate-500"
              />
            </div>

            {/* Target Calories Override */}
            <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-4 space-y-3">
              <h3 className="font-game text-base text-emerald-400">TARGET CALORIES (OPTIONAL)</h3>
              <input
                type="number"
                value={profile.targetCalories || ''}
                onChange={(e) => setProfile({ ...profile, targetCalories: e.target.value ? parseInt(e.target.value) : undefined })}
                placeholder="Leave empty for AI calculation"
                className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:ring-1 ring-emerald-500/50 placeholder:text-slate-500"
              />
            </div>

            {/* Save & Generate */}
            <div className="space-y-3">
              <button
                onClick={() => {
                  saveAll(profile, undefined, undefined);
                }}
                className="w-full bg-slate-800 text-emerald-400 font-bold py-3 rounded-xl border border-emerald-500/30 hover:bg-slate-700 transition-all text-sm"
              >
                SAVE PROFILE
              </button>
              <button
                onClick={handleGeneratePlan}
                disabled={isGenerating}
                className="w-full bg-emerald-600 text-white font-bold py-4 rounded-xl flex items-center justify-center gap-2 hover:bg-emerald-500 transition-all shadow-[0_0_20px_rgba(16,185,129,0.3)] disabled:opacity-50"
              >
                {isGenerating ? (
                  <><Loader2 size={18} className="animate-spin" /> GENERATING PLAN...</>
                ) : (
                  <><Sparkles size={18} /> GENERATE DIET PLAN</>
                )}
              </button>
            </div>
          </div>
        )}

        {/* ===== PLAN TAB ===== */}
        {activeTab === 'plan' && (
          <div className="space-y-4">
            {currentPlan ? (() => {
              const isRestMode = dayMode === 'rest' && currentPlan.restDayPlan;
              const activePlan = isRestMode ? currentPlan.restDayPlan! : currentPlan;
              return (
              <>
                {/* Training Day / Rest Day Toggle */}
                {currentPlan.restDayPlan && (
                  <div className="flex bg-slate-900/60 border border-white/10 rounded-xl p-1 gap-1">
                    <button
                      onClick={() => setDayMode('training')}
                      className={`flex-1 py-2 rounded-lg text-xs font-game tracking-wider transition-all flex items-center justify-center gap-1.5 ${
                        dayMode === 'training'
                          ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Flame size={12} /> TRAINING DAY
                    </button>
                    <button
                      onClick={() => setDayMode('rest')}
                      className={`flex-1 py-2 rounded-lg text-xs font-game tracking-wider transition-all flex items-center justify-center gap-1.5 ${
                        dayMode === 'rest'
                          ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Heart size={12} /> REST DAY
                    </button>
                  </div>
                )}

                {/* Macro Summary */}
                <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-game text-base text-emerald-400">
                      {isRestMode ? 'REST DAY MACROS' : 'TRAINING DAY MACROS'}
                    </h3>
                    <span className="text-xs text-slate-400">
                      {new Date(currentPlan.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    <div className="bg-slate-950 rounded-xl p-3 text-center">
                      <div className="text-lg font-bold text-orange-400">{activePlan.totalCalories}</div>
                      <div className="text-xs text-slate-500 font-game">KCAL</div>
                    </div>
                    <div className="bg-slate-950 rounded-xl p-3 text-center">
                      <div className="text-lg font-bold text-red-400">{activePlan.totalProtein}g</div>
                      <div className="text-xs text-slate-500 font-game">PROTEIN</div>
                    </div>
                    <div className="bg-slate-950 rounded-xl p-3 text-center">
                      <div className="text-lg font-bold text-blue-400">{activePlan.totalCarbs}g</div>
                      <div className="text-xs text-slate-500 font-game">CARBS</div>
                    </div>
                    <div className="bg-slate-950 rounded-xl p-3 text-center">
                      <div className="text-lg font-bold text-yellow-400">{activePlan.totalFat}g</div>
                      <div className="text-xs text-slate-500 font-game">FAT</div>
                    </div>
                  </div>
                  {currentPlan.aiNotes && (
                    <div className="mt-3 bg-emerald-500/5 border border-emerald-500/20 rounded-xl p-3">
                      <p className="text-xs text-emerald-200">{currentPlan.aiNotes}</p>
                    </div>
                  )}
                </div>

                {/* Recipes */}
                {(['breakfast', 'lunch', 'dinner', 'snack'] as const).map(mealType => {
                  const meals = (activePlan.recipes ?? []).filter(r => r.mealType === mealType);
                  if (meals.length === 0) return null;
                  return (
                    <div key={mealType} className="space-y-2">
                      <h3 className="font-game text-sm text-slate-300 uppercase px-1">{mealType}</h3>
                      {meals.map(recipe => {
                        const isExpanded = expandedRecipe === recipe.id;
                        const servingMult = (recipe.adjustedServings || recipe.servings) / recipe.servings;
                        return (
                          <div key={recipe.id} className="bg-slate-900/60 border border-white/10 rounded-2xl overflow-hidden">
                            <button
                              onClick={() => setExpandedRecipe(isExpanded ? null : recipe.id)}
                              className="w-full p-4 flex items-center gap-3 hover:bg-slate-800/40 transition-all"
                            >
                              <div className="w-10 h-10 bg-emerald-500/10 border border-emerald-500/20 rounded-full flex items-center justify-center text-emerald-400">
                                <Utensils size={18} />
                              </div>
                              <div className="flex-1 text-left">
                                <div className="font-bold text-white text-base">{recipe.name}</div>
                                <div className="text-xs text-slate-400">
                                  {Math.round(recipe.calories * servingMult)} kcal | P:{Math.round(recipe.protein * servingMult)}g C:{Math.round(recipe.carbs * servingMult)}g F:{Math.round(recipe.fat * servingMult)}g
                                </div>
                              </div>
                              {isExpanded ? <ChevronUp size={16} className="text-slate-500" /> : <ChevronDown size={16} className="text-slate-500" />}
                            </button>
                            
                            {isExpanded && (
                              <div className="px-4 pb-4 space-y-3 border-t border-white/5 pt-3">
                                {/* Serving Adjuster */}
                                <div className="flex items-center justify-between bg-slate-950 rounded-xl px-4 py-2">
                                  <span className="text-xs text-slate-300 font-bold">SERVINGS</span>
                                  <div className="flex items-center gap-3">
                                    <button 
                                      onClick={() => adjustServings(recipe.id, -0.5)}
                                      className="w-7 h-7 bg-slate-800 rounded-full flex items-center justify-center text-white hover:bg-slate-700"
                                    >
                                      <Minus size={14} />
                                    </button>
                                    <span className="text-white font-bold text-sm w-8 text-center">
                                      {recipe.adjustedServings || recipe.servings}
                                    </span>
                                    <button 
                                      onClick={() => adjustServings(recipe.id, 0.5)}
                                      className="w-7 h-7 bg-slate-800 rounded-full flex items-center justify-center text-white hover:bg-slate-700"
                                    >
                                      <Plus size={14} />
                                    </button>
                                  </div>
                                </div>

                                {/* Ingredients */}
                                <div>
                                  <h4 className="text-xs text-emerald-400 font-game mb-2">INGREDIENTS</h4>
                                  <ul className="space-y-1">
                                    {recipe.ingredients.map((ing, i) => (
                                      <li key={i} className="text-sm text-slate-200 flex items-start gap-2">
                                        <span className="text-emerald-500 mt-0.5">•</span>
                                        {ing}
                                      </li>
                                    ))}
                                  </ul>
                                </div>

                                {/* Instructions */}
                                <div>
                                  <h4 className="text-xs text-emerald-400 font-game mb-2">INSTRUCTIONS</h4>
                                  <p className="text-sm text-slate-300 leading-relaxed">{recipe.instructions}</p>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}

                {/* Regenerate Button */}
                <button
                  onClick={handleGeneratePlan}
                  disabled={isGenerating}
                  className="w-full bg-slate-800 text-emerald-400 font-bold py-3 rounded-xl border border-emerald-500/30 flex items-center justify-center gap-2 hover:bg-slate-700 transition-all disabled:opacity-50 text-sm"
                >
                  {isGenerating ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
                  REGENERATE PLAN
                </button>
              </>
              );
            })() : (
              <div className="text-center py-16 text-slate-500 space-y-4">
                <Utensils size={48} className="mx-auto opacity-30" />
                <p className="font-game text-xl">NO DIET PLAN YET</p>
                <p className="text-sm">Set up your profile first, then generate a plan</p>
                <button
                  onClick={() => setActiveTab('profile')}
                  className="bg-emerald-600 text-white font-bold py-3 px-6 rounded-xl inline-flex items-center gap-2 hover:bg-emerald-500 transition-all"
                >
                  <Target size={16} /> SET UP PROFILE
                </button>
              </div>
            )}
          </div>
        )}

        {/* ===== GROCERY TAB ===== */}
        {activeTab === 'cook' && (
          <div className="space-y-4">
            {/* Header + Daily Macro Targets */}
            <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-4 space-y-3">
              <h3 className="font-game text-base text-emerald-400 flex items-center gap-1.5">
                <ChefHat size={16} /> AI RECIPE GENERATOR
              </h3>
              <p className="text-xs text-slate-400">Tell the AI what ingredients you have and it will generate a macro-optimised recipe.</p>
              {currentPlan && (
                <div className="grid grid-cols-4 gap-2 pt-1">
                  {[
                    { label: 'KCAL', value: currentPlan.totalCalories, color: 'text-orange-400' },
                    { label: 'PRO', value: `${currentPlan.totalProtein}g`, color: 'text-red-400' },
                    { label: 'CARB', value: `${currentPlan.totalCarbs}g`, color: 'text-amber-400' },
                    { label: 'FAT', value: `${currentPlan.totalFat}g`, color: 'text-yellow-400' },
                  ].map(m => (
                    <div key={m.label} className="bg-slate-800/60 rounded-xl p-2 text-center">
                      <div className={`text-sm font-bold ${m.color}`}>{m.value}</div>
                      <div className="text-xs text-slate-500">{m.label}/day</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Input */}
            <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-4 space-y-3">
              <div>
                <label className="text-xs text-slate-400 uppercase font-bold block mb-1.5">Ingredients you have</label>
                <textarea
                  value={cookIngredients}
                  onChange={(e) => setCookIngredients(e.target.value)}
                  placeholder="e.g. chicken breast, broccoli, olive oil, garlic, rice..."
                  rows={3}
                  className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500/50 placeholder:text-slate-600 resize-none"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 uppercase font-bold block mb-1.5">Meal Type</label>
                <div className="flex gap-2">
                  {(['breakfast', 'lunch', 'dinner', 'snack'] as const).map(m => (
                    <button
                      key={m}
                      onClick={() => setCookMealType(m)}
                      className={`flex-1 py-1.5 text-xs font-game rounded-lg transition-all capitalize ${
                        cookMealType === m ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              <button
                onClick={handleGenerateRecipe}
                disabled={isCooking || !cookIngredients.trim()}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-game rounded-xl transition-all disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isCooking ? <><Loader2 size={16} className="animate-spin" /> Generating...</> : <><Sparkles size={16} /> Generate Recipe</>}
              </button>
            </div>

            {/* Recipe Result */}
            {cookResult && (
              <div className="bg-slate-900/60 border border-emerald-500/20 rounded-2xl p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-game text-base text-emerald-400">{cookResult.name}</h4>
                  <span className="text-xs text-slate-400">{cookResult.prepTime}</span>
                </div>

                {/* Macros */}
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { label: 'KCAL', value: cookResult.macros?.calories, color: 'text-orange-400' },
                    { label: 'PRO', value: `${cookResult.macros?.protein}g`, color: 'text-red-400' },
                    { label: 'CARB', value: `${cookResult.macros?.carbs}g`, color: 'text-amber-400' },
                    { label: 'FAT', value: `${cookResult.macros?.fat}g`, color: 'text-yellow-400' },
                  ].map(m => (
                    <div key={m.label} className="bg-slate-800/60 rounded-xl p-2 text-center">
                      <div className={`text-sm font-bold ${m.color}`}>{m.value}</div>
                      <div className="text-xs text-slate-500">{m.label}</div>
                    </div>
                  ))}
                </div>

                {/* Ingredients */}
                <div>
                  <h5 className="text-xs font-game text-slate-300 uppercase mb-2">Ingredients</h5>
                  <ul className="space-y-1">
                    {(cookResult.ingredients || []).map((ing: string, i: number) => (
                      <li key={i} className="text-sm text-slate-300 flex items-start gap-2">
                        <span className="text-emerald-500 mt-0.5">•</span>
                        {ing}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Instructions */}
                <div>
                  <h5 className="text-xs font-game text-slate-300 uppercase mb-2">Instructions</h5>
                  <ol className="space-y-2">
                    {(cookResult.instructions || []).map((step: string, i: number) => (
                      <li key={i} className="text-sm text-slate-300 flex items-start gap-2">
                        <span className="text-xs font-bold text-emerald-500 mt-0.5 min-w-[18px]">{i + 1}.</span>
                        {step}
                      </li>
                    ))}
                  </ol>
                </div>

                {cookResult.notes && (
                  <p className="text-xs text-slate-400 italic border-t border-white/5 pt-3">{cookResult.notes}</p>
                )}

                {/* Action Buttons */}
                <div className="flex gap-2 pt-2 border-t border-white/5">
                  <button
                    onClick={() => {
                      addFoodEntry({
                        name: cookResult.name || 'AI Recipe',
                        calories: cookResult.macros?.calories || 0,
                        protein: cookResult.macros?.protein || 0,
                        carbs: cookResult.macros?.carbs || 0,
                        fat: cookResult.macros?.fat || 0,
                        servings: 1,
                        servingSize: '1 serving',
                        source: 'manual',
                      });
                      setActiveTab('nutrition');
                    }}
                    className="flex-1 py-2 bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold rounded-xl transition-all flex items-center justify-center gap-1.5"
                  >
                    <Plus size={14} /> Add to Log
                  </button>
                  <button
                    onClick={() => {
                      if (!currentPlan) return;
                      const newRecipe: Recipe = {
                        id: `recipe-cook-${Date.now()}`,
                        name: cookResult.name || 'AI Recipe',
                        mealType: cookMealType as any || 'lunch',
                        ingredients: cookResult.ingredients || [],
                        instructions: (cookResult.instructions || []).join('\n'),
                        calories: cookResult.macros?.calories || 0,
                        protein: cookResult.macros?.protein || 0,
                        carbs: cookResult.macros?.carbs || 0,
                        fat: cookResult.macros?.fat || 0,
                        servings: 1,
                      };
                      const newPlan = { ...currentPlan, recipes: [...currentPlan.recipes, newRecipe] };
                      setCurrentPlan(newPlan);
                      saveAll(undefined, undefined, newPlan);
                    }}
                    className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold rounded-xl transition-all flex items-center justify-center gap-1.5"
                  >
                    <Star size={14} /> Save Recipe
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ===== NUTRITION TRACKER TAB ===== */}
        {activeTab === 'nutrition' && (
          <div className="space-y-4">
            {/* Macro Targets Banner */}
            {targets ? (
              <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-4">
                <div className="flex items-center justify-between mb-1">
                  <h3 className="font-game text-base text-amber-400 flex items-center gap-1.5"><Flame size={16} /> TODAY'S MACROS</h3>
                  {!carbCycling && (
                    <button onClick={() => { setMacroForm(targets); setShowMacroSettings(true); }} className="text-xs text-slate-400 hover:text-white font-game">EDIT</button>
                  )}
                </div>

                {/* Carb-cycling day-type switch — drives which macro band today must hit. */}
                {carbCycling && (
                  <div className="mb-3">
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => changeDayMode('training')}
                        className={`flex-1 text-xs font-game py-1.5 rounded-lg border transition-all ${
                          dayMode === 'training'
                            ? 'bg-blue-500/20 border-blue-500/40 text-blue-300'
                            : 'bg-slate-800/40 border-white/10 text-slate-400'
                        }`}
                      >訓練日 · 高碳</button>
                      <button
                        onClick={() => changeDayMode('rest')}
                        className={`flex-1 text-xs font-game py-1.5 rounded-lg border transition-all ${
                          dayMode === 'rest'
                            ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                            : 'bg-slate-800/40 border-white/10 text-slate-400'
                        }`}
                      >休息日 · 低碳</button>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1.5 flex items-center gap-1">
                      <Utensils size={11} /> 碳循環 · 全日 {restActive ? currentPlan!.restDayPlan!.totalCalories : currentPlan!.totalCalories} kcal，蛋白質 {restActive ? currentPlan!.restDayPlan!.totalProtein : currentPlan!.totalProtein}g 為下限（多吃不扣分）
                    </div>
                    {loggedWorkoutToday && restActive && (
                      <div className="text-[11px] text-amber-300/90 bg-amber-500/5 border border-amber-500/20 rounded-lg px-2 py-1 mt-1.5">
                        ⚠️ 今天已有訓練紀錄，確定要用休息日（低碳）嗎？
                      </div>
                    )}
                    <div className="text-[10px] text-slate-600 mt-1">已記住今天的選擇，下次打開不會重置。</div>
                  </div>
                )}
                {!carbCycling && !nutritionData.macroTargets && currentPlan && (
                  <div className="text-xs text-slate-400 mb-3 flex items-center gap-1">
                    <Utensils size={12} /> Auto-synced from diet plan ({currentPlan.totalCalories} kcal target, ±5%)
                  </div>
                )}
                {!carbCycling && nutritionData.macroTargets && (
                  <div className="text-xs text-slate-400 mb-3">Custom targets (manually set)</div>
                )}

                {/* One indicator per macro: a bar with the ±5% target band shaded. */}
                <div className="space-y-3">
                  {([
                    { label: 'CALORIES', current: todayLog.totalCalories, min: targets.calories.min, max: targets.calories.max, color: 'bg-orange-500', text: 'text-orange-400', unit: '' },
                    { label: 'PROTEIN', current: todayLog.totalProtein, min: targets.protein.min, max: targets.protein.max, color: 'bg-red-500', text: 'text-red-400', unit: 'g' },
                    { label: 'CARBS', current: todayLog.totalCarbs, min: targets.carbs.min, max: targets.carbs.max, color: 'bg-blue-500', text: 'text-blue-400', unit: 'g' },
                    { label: 'FAT', current: todayLog.totalFat, min: targets.fat.min, max: targets.fat.max, color: 'bg-yellow-500', text: 'text-yellow-400', unit: 'g' },
                  ] as const).map(macro => {
                    // A sentinel max (protein floor: "hit min, no upper limit") — show
                    // it as a ≥floor goal rather than an off-scale ±band.
                    const isFloor = macro.max >= 5000;
                    const target = isFloor ? macro.min : Math.round((macro.min + macro.max) / 2);
                    const hitPct = target > 0 ? Math.round((macro.current / target) * 100) : 0;
                    const inRange = isFloor ? macro.current >= macro.min : (macro.current >= macro.min && macro.current <= macro.max);
                    const over = isFloor ? false : macro.current > macro.max;
                    // Scale the axis past the max so an overshoot is still readable
                    // and the narrow ±5% band doesn't sit flush against the end.
                    // For a floor, anchor the axis on the floor value instead.
                    const axisMax = isFloor ? macro.min * 1.6 : (macro.max > 0 ? macro.max * 1.25 : 1);
                    const bandLeft = (macro.min / axisMax) * 100;
                    const bandWidth = isFloor ? (100 - bandLeft) : (((macro.max - macro.min) / axisMax) * 100);
                    const pct = Math.min(100, (macro.current / axisMax) * 100);
                    return (
                      <div key={macro.label}>
                        <div className="flex items-baseline justify-between mb-1">
                          <span className={`text-xs font-game ${macro.text}`}>{macro.label}</span>
                          <span className={`text-xs font-bold ${inRange ? 'text-emerald-400' : over ? 'text-red-400' : 'text-slate-300'}`}>
                            {macro.current}{macro.unit || ''} / {isFloor ? '≥' : ''}{target}{macro.unit || ''}
                            <span className="text-slate-500 font-normal"> · {hitPct}%</span>
                            {inRange && ' ✓'}
                          </span>
                        </div>
                        <div className="h-3 bg-slate-800 rounded-full overflow-hidden relative">
                          {/* target band (or ≥floor region) */}
                          <div
                            className="absolute top-0 bottom-0 bg-emerald-500/25 border-x border-emerald-500/50"
                            style={{ left: `${bandLeft}%`, width: `${bandWidth}%` }}
                          />
                          <div className={`h-full rounded-full transition-all relative ${inRange ? 'bg-emerald-500' : over ? 'bg-red-500' : macro.color}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                {todayLog.macroHit && (
                  <div className="mt-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3 flex items-center gap-2">
                    <Zap size={18} className="text-emerald-400" />
                    <span className="text-sm text-emerald-300 font-bold">ALL MACROS HIT! +25% XP buff for 12 hours!</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-4 text-center space-y-2">
                  <Flame size={32} className="mx-auto text-amber-400/40" />
                  <p className="font-game text-base text-slate-300">NO MACRO TARGETS</p>
                  <p className="text-sm text-slate-400">Generate a diet plan first, and targets will auto-sync. Or set them manually.</p>
                </div>
                <button
                  onClick={() => setShowMacroSettings(true)}
                  className="w-full bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 flex items-center gap-3 hover:bg-amber-500/20 transition-all"
                >
                  <Flame size={20} className="text-amber-400" />
                  <div className="text-left">
                    <div className="text-sm font-bold text-amber-100">SET MANUAL TARGETS</div>
                    <div className="text-xs text-amber-400/60">Or generate a plan to auto-fill</div>
                  </div>
                </button>
              </div>
            )}

            {/* ===== 食譜計算機（從食物庫挑食材，解出當日克數） ===== */}
            <div className="bg-slate-900/60 border border-emerald-500/20 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-game text-base text-emerald-300 flex items-center gap-1.5"><Utensils size={16} /> 食譜計算機</h3>
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-700/50 text-slate-300">
                  {restActive ? '休息日 · 低碳' : carbCycling ? '訓練日 · 高碳' : '今日目標'}
                </span>
              </div>

              {!mealPointTarget ? (
                <p className="text-xs text-slate-500 italic py-2">尚無當日巨量目標 —— 先設定飲食計畫或手動目標。</p>
              ) : solverItems.length === 0 ? (
                <div className="space-y-2 py-1">
                  <p className="text-xs text-slate-400 leading-relaxed">
                    從食物庫挑食材加入食譜，系統會依當日目標解出每樣該吃幾克。
                  </p>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => setShowIngredientPicker(true)}
                      className="flex-1 text-xs font-game py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 transition-all flex items-center justify-center gap-1"
                    ><Plus size={12} /> 從食物庫加入</button>
                    <button
                      onClick={seedRecipeFromFixedMeals}
                      className="flex-1 text-xs font-game py-2 rounded-lg bg-violet-500/15 border border-violet-500/30 text-violet-300 hover:bg-violet-500/25 transition-all"
                      title="把乳清MIX + 雞胸肉燉菜的食材一次建進食物庫並選入"
                    >載入我的固定兩餐</button>
                  </div>
                </div>
              ) : solvedRecipe && (
                <>
                  <div className="text-[11px] text-slate-400">
                    目標 {Math.round(solvedRecipe.target.cal)} kcal · P{Math.round(solvedRecipe.target.p)} / C{Math.round(solvedRecipe.target.c)} / F{Math.round(solvedRecipe.target.f)}
                  </div>

                  {/* 解出的每樣食材份量 */}
                  <div className="space-y-1">
                    {solvedRecipe.items.map((it, i) => {
                      const amt = solvedRecipe.amounts[i];
                      const m = it.perUnit;
                      return (
                        <div key={it.id} className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 border ${
                          it.locked ? 'bg-amber-500/5 border-amber-500/30' : 'bg-slate-800/40 border-transparent'
                        }`}>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm text-white truncate flex items-center gap-1">
                              {it.locked && <Lock size={11} className="text-amber-400 shrink-0" />}
                              {it.name}
                            </div>
                            <div className="text-[10px] text-slate-500 tabular-nums">
                              {Math.round(m.cal * amt)}kcal · P{Math.round(m.p * amt)} C{Math.round(m.c * amt)} F{Math.round(m.f * amt)}
                            </div>
                          </div>

                          {it.locked ? (
                            <input
                              type="number"
                              value={amt}
                              min={0}
                              onChange={e => setLockedAmount(it.id, parseFloat(e.target.value))}
                              onFocus={e => e.currentTarget.select()}
                              className="w-16 bg-slate-900 border border-amber-500/40 rounded-lg px-1.5 py-1 text-right text-base font-bold text-amber-300 tabular-nums focus:outline-none focus:border-amber-400 shrink-0"
                            />
                          ) : (
                            <span className="text-base font-bold text-emerald-300 tabular-nums shrink-0">{amt}</span>
                          )}
                          <span className="text-xs text-slate-500 shrink-0 -ml-1">{it.unit}</span>

                          <button
                            onClick={() => toggleRecipeLock(it.id, amt)}
                            className={`shrink-0 transition-colors ${it.locked ? 'text-amber-400 hover:text-amber-300' : 'text-slate-600 hover:text-amber-400'}`}
                            title={it.locked ? '解鎖 — 交回系統自動計算' : '鎖定這個份量 — 由其他食材去補足目標'}
                          >{it.locked ? <Lock size={14} /> : <Unlock size={14} />}</button>
                          <button
                            onClick={() => removeRecipeIngredient(it.id)}
                            className="text-slate-600 hover:text-red-400 shrink-0"
                            title="從食譜移除"
                          ><Trash2 size={14} /></button>
                        </div>
                      );
                    })}
                  </div>

                  {/* 合計 vs 目標 */}
                  <div className="grid grid-cols-4 gap-1.5 text-center">
                    {([
                      { label: 'KCAL', val: solvedRecipe.total.cal, tgt: solvedRecipe.target.cal, floor: false },
                      { label: 'P', val: solvedRecipe.total.p, tgt: solvedRecipe.target.p, floor: true },
                      { label: 'C', val: solvedRecipe.total.c, tgt: solvedRecipe.target.c, floor: false },
                      { label: 'F', val: solvedRecipe.total.f, tgt: solvedRecipe.target.f, floor: false },
                    ] as const).map(m => {
                      const dev = m.tgt > 0 ? (m.val - m.tgt) / m.tgt : 0;
                      const ok = m.floor ? m.val >= m.tgt * 0.98 : Math.abs(dev) <= 0.1;
                      const color = ok ? 'text-emerald-400' : Math.abs(dev) <= 0.2 ? 'text-amber-400' : 'text-rose-400';
                      return (
                        <div key={m.label} className="bg-slate-800/40 rounded-lg py-1.5">
                          <div className="text-[10px] text-slate-500 font-game">{m.label}</div>
                          <div className={`text-sm font-bold ${color}`}>{Math.round(m.val)}</div>
                          <div className="text-[10px] text-slate-600">/ {Math.round(m.tgt)}</div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex gap-1.5">
                    <button
                      onClick={() => setShowIngredientPicker(true)}
                      className="flex-1 text-xs font-game py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20 transition-all flex items-center justify-center gap-1"
                    ><Plus size={12} /> 加入食材</button>
                    <button
                      onClick={logRecipeToday}
                      className="flex-[1.4] text-xs font-game py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-bold transition-all flex items-center justify-center gap-1"
                      title="把上面的份量一次記進今天的營養紀錄"
                    ><Check size={13} /> 一鍵記錄今日食譜</button>
                  </div>

                  <div className="text-[10px] text-slate-600 leading-snug">
                    ※ 點 🔓 可鎖定某樣的克數（例如「今天就是要吃 300g 雞胸」），系統只調整其餘食材去補足當日目標。
                    食材數多於 4 樣時解不唯一，系統取最接近你原本份量的那組。
                  </div>
                </>
              )}
            </div>

            {/* Food Input Methods */}
            <div className="space-y-2">
              {/* Barcode Scanner */}
              <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-3">
                <div className="flex items-center gap-2">
                  <ScanBarcode size={18} className="text-cyan-400 shrink-0" />
                  <input
                    type="text"
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                    placeholder="Enter barcode or scan with camera..."
                    className="flex-1 bg-transparent text-white text-sm focus:outline-none placeholder:text-slate-500"
                    onKeyDown={(e) => e.key === 'Enter' && handleBarcodeLookup()}
                  />
                  <button
                    onClick={startCameraScan}
                    disabled={isScanningBarcode}
                    className="p-2 bg-cyan-600 text-white rounded-lg hover:bg-cyan-500 disabled:opacity-50"
                    title="Scan with camera"
                  >
                    <Camera size={18} />
                  </button>
                  <button
                    onClick={handleBarcodeLookup}
                    disabled={isScanningBarcode || !barcodeInput.trim()}
                    className="px-3 py-1 bg-cyan-600 text-white text-xs font-bold rounded-lg hover:bg-cyan-500 disabled:opacity-50"
                  >
                    {isScanningBarcode ? '...' : 'LOOK UP'}
                  </button>
                </div>
              </div>

              {/* Camera scan overlay - aligned to top */}
              {showCameraScan && (
                <div className="fixed inset-0 z-[300] bg-black/90 flex flex-col items-center pt-6 pb-6 px-4 overflow-auto">
                  <div className="w-full max-w-md flex-shrink-0">
                    <div id="barcode-scanner-root" className="rounded-2xl overflow-hidden bg-slate-900" />
                    {cameraError && (
                      <p className="mt-2 text-sm text-red-400 text-center">{cameraError}</p>
                    )}
                    <p className="mt-2 text-xs text-slate-400 text-center">Point your camera at a barcode</p>
                  </div>
                  <div className="mt-4 flex-shrink-0 relative z-10">
                    <button
                      type="button"
                      onClick={() => void stopCameraScan()}
                      className="px-4 py-2 bg-slate-600 text-white text-sm font-bold rounded-xl hover:bg-slate-500"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Search existing food (saved + today) */}
              <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-3">
                <div className="flex items-center gap-2">
                  <Star size={18} className="text-amber-400 shrink-0" />
                  <input
                    type="text"
                    value={existingFoodSearchQuery}
                    onChange={(e) => setExistingFoodSearchQuery(e.target.value)}
                    placeholder="Search saved / today's food..."
                    className="flex-1 bg-transparent text-white text-sm focus:outline-none placeholder:text-slate-500"
                  />
                </div>
                {existingFoodSearchQuery.trim() && (existingSearchFiltered.saved.length > 0 || existingSearchFiltered.today.length > 0) && (
                  <div className="mt-2 max-h-40 overflow-y-auto rounded-xl border border-white/5 divide-y divide-white/5">
                    {existingSearchFiltered.saved.map((saved) => (
                      <button
                        key={saved.id}
                        onClick={() => addFromSaved(saved)}
                        className="w-full px-3 py-2 flex items-center gap-2 hover:bg-slate-800/40 text-left"
                      >
                        <Star size={14} className="text-amber-400 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm text-white font-bold truncate">{saved.name}</div>
                          <div className="text-xs text-slate-400">{saved.servingSize} | P:{saved.protein}g C:{saved.carbs}g F:{saved.fat}g</div>
                        </div>
                        <Plus size={14} className="text-emerald-400 shrink-0" />
                      </button>
                    ))}
                    {existingSearchFiltered.today.map((entry) => (
                      <button
                        key={entry.id}
                        onClick={() => addCopyOfEntry(entry)}
                        className="w-full px-3 py-2 flex items-center gap-2 hover:bg-slate-800/40 text-left"
                      >
                        <Utensils size={14} className="text-slate-400 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm text-white font-bold truncate">{entry.name}</div>
                          <div className="text-xs text-slate-400">{entry.servingSize || '1 serving'} | {Math.round(entry.calories * entry.servings)} kcal</div>
                        </div>
                        <Plus size={14} className="text-emerald-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Food Search (API) */}
              <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-3">
                <div className="flex items-center gap-2">
                  <Search size={18} className="text-blue-400 shrink-0" />
                  <input
                    type="text"
                    value={foodSearchQuery}
                    onChange={(e) => setFoodSearchQuery(e.target.value)}
                    placeholder="Search food (database)..."
                    className="flex-1 bg-transparent text-white text-sm focus:outline-none placeholder:text-slate-500"
                    onKeyDown={(e) => e.key === 'Enter' && handleFoodSearch()}
                  />
                  <button
                    onClick={handleFoodSearch}
                    disabled={isSearching || !foodSearchQuery.trim()}
                    className="px-3 py-1 bg-blue-600 text-white text-xs font-bold rounded-lg hover:bg-blue-500 disabled:opacity-50"
                  >
                    {isSearching ? <Loader2 size={14} className="animate-spin" /> : 'SEARCH'}
                  </button>
                </div>
              </div>

              {/* Search Results (API) - click opens adjust-grams popup */}
              {searchResults.length > 0 && (
                <div className="bg-slate-900/60 border border-blue-500/20 rounded-2xl overflow-hidden">
                  <div className="px-3 py-2 border-b border-white/5 flex items-center justify-between">
                    <span className="text-xs text-blue-400 font-game">SEARCH RESULTS</span>
                    <button onClick={() => setSearchResults([])} className="text-slate-500 hover:text-white"><X size={14} /></button>
                  </div>
                  {searchResults.map((item, i) => (
                    <button
                      key={i}
                      onClick={() => openAdjustGrams(item)}
                      className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-slate-800/40 transition-all border-b border-white/5 last:border-0"
                    >
                      <div className="flex-1 text-left">
                        <div className="text-sm text-white font-bold">{item.name}</div>
                        <div className="text-xs text-slate-400">{item.servingSize} | {item.calories} kcal | P:{item.protein}g C:{item.carbs}g F:{item.fat}g</div>
                      </div>
                      <Plus size={16} className="text-emerald-400" />
                    </button>
                  ))}
                </div>
              )}

              {/* Adjust grams popup (when adding from API search) - aligned to top */}
              {adjustGramsItem && (
                <div className="fixed inset-0 z-[250] bg-black/70 backdrop-blur-sm flex items-start justify-center pt-6 p-4 overflow-auto" onClick={closeAdjustGrams}>
                  <div className="bg-slate-900 border border-white/20 rounded-2xl p-4 w-full max-w-sm shadow-xl" onClick={e => e.stopPropagation()}>
                    <div className="flex items-center justify-between mb-3">
                      <span className="font-game text-sm text-blue-400">ADJUST AMOUNT</span>
                      <button onClick={closeAdjustGrams} className="text-slate-500 hover:text-white"><X size={18} /></button>
                    </div>
                    <p className="text-white font-bold mb-2 truncate">{adjustGramsItem.name}</p>
                    <p className="text-xs text-slate-400 mb-3">
                      Per {adjustGramsItem.unitBased ? (adjustGramsItem.servingSize || '1 serving') : `${adjustGramsItem.referenceGrams || 100}g`}:
                      {' '}{adjustGramsItem.calories} kcal | P:{adjustGramsItem.protein}g C:{adjustGramsItem.carbs}g F:{adjustGramsItem.fat}g
                    </p>
                    <label className="block text-xs text-slate-400 mb-1">
                      {adjustGramsItem.unitBased ? `Amount (x ${adjustGramsItem.servingSize || 'serving'})` : 'Amount (grams)'}
                    </label>
                    <input
                      type="number"
                      min={adjustGramsItem.unitBased ? 0.25 : 1}
                      step={adjustGramsItem.unitBased ? 0.25 : 1}
                      value={adjustGramsInput}
                      onChange={(e) => setAdjustGramsInput(e.target.value)}
                      className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 ring-blue-500/50 mb-3"
                    />
                    {(() => {
                      const { entered, mult } = adjustAmounts(adjustGramsItem, adjustGramsInput);
                      const scale = (v: number) => Math.round(v * mult * 10) / 10;
                      const amountLabel = adjustGramsItem.unitBased
                        ? `${entered} x ${adjustGramsItem.servingSize || 'serving'}`
                        : `${entered}g`;
                      return (
                        <p className="text-xs text-emerald-400 mb-4">
                          Preview: {amountLabel} → {scale(adjustGramsItem.calories)} kcal | P:{scale(adjustGramsItem.protein)}g C:{scale(adjustGramsItem.carbs)}g F:{scale(adjustGramsItem.fat)}g
                        </p>
                      );
                    })()}
                    <div className="flex gap-2">
                      <button onClick={closeAdjustGrams} className="flex-1 py-2 rounded-xl text-sm font-bold border border-white/20 text-slate-400 hover:text-white">Cancel</button>
                      <button onClick={addFromSearchWithGrams} className="flex-1 py-2 rounded-xl text-sm font-bold bg-blue-600 text-white hover:bg-blue-500">Add to log</button>
                    </div>
                  </div>
                </div>
              )}

              {/* Action Buttons Row */}
              <div className="flex gap-2">
                <button
                  onClick={() => setShowAIPhotoAdd(!showAIPhotoAdd)}
                  className={`flex-1 py-2 rounded-xl text-xs font-game border transition-all flex items-center justify-center gap-1.5 ${showAIPhotoAdd ? 'bg-emerald-600 text-white border-emerald-500' : 'bg-slate-900/60 text-slate-400 border-white/10 hover:text-white'}`}
                >
                  <Camera size={14} /> AI PHOTO
                </button>
                <button
                  onClick={() => setShowManualAdd(!showManualAdd)}
                  className={`flex-1 py-2 rounded-xl text-xs font-game border transition-all flex items-center justify-center gap-1.5 ${showManualAdd ? 'bg-emerald-600 text-white border-emerald-500' : 'bg-slate-900/60 text-slate-400 border-white/10 hover:text-white'}`}
                >
                  <Plus size={14} /> MANUAL
                </button>
                <button
                  onClick={() => setShowSavedFoods(!showSavedFoods)}
                  className={`flex-1 py-2 rounded-xl text-xs font-game border transition-all flex items-center justify-center gap-1.5 ${showSavedFoods ? 'bg-amber-600 text-white border-amber-500' : 'bg-slate-900/60 text-slate-400 border-white/10 hover:text-white'}`}
                >
                  <Star size={14} /> SAVED ({nutritionData.savedFoods.length})
                </button>
                <button
                  onClick={() => setShowNutritionHistory(!showNutritionHistory)}
                  className={`flex-1 py-2 rounded-xl text-xs font-game border transition-all flex items-center justify-center gap-1.5 ${showNutritionHistory ? 'bg-purple-600 text-white border-purple-500' : 'bg-slate-900/60 text-slate-400 border-white/10 hover:text-white'}`}
                >
                  <BarChart3 size={14} /> HISTORY
                </button>
              </div>
            </div>

            {/* AI Photo Add Form */}
            {showAIPhotoAdd && (
              <div className="bg-slate-900/60 border border-emerald-500/20 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-game text-sm text-emerald-400 flex items-center gap-2"><Camera size={16} /> AI PHOTO ANALYSIS</h3>
                  <button onClick={() => setShowAIPhotoAdd(false)} className="text-slate-500 hover:text-white"><X size={16} /></button>
                </div>
                
                <div 
                  onClick={() => aiPhotoInputRef.current?.click()}
                  className="w-full h-40 bg-slate-950 border-2 border-dashed border-white/10 rounded-xl flex flex-col items-center justify-center cursor-pointer hover:border-emerald-500/50 transition-all overflow-hidden relative"
                >
                  {aiPhotoData.image ? (
                    <>
                      <img src={aiPhotoData.image} alt="Food" className="w-full h-full object-cover opacity-60" />
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/40">
                        <RefreshCw size={24} className="text-white mb-1" />
                        <span className="text-xs text-white font-bold">CHANGE PHOTO</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <Camera size={32} className="text-slate-600 mb-2" />
                      <span className="text-xs text-slate-500 font-bold">TAKE PICTURE OR UPLOAD</span>
                    </>
                  )}
                  <input 
                    type="file" 
                    ref={aiPhotoInputRef} 
                    onChange={handleFileChange} 
                    accept="image/*" 
                    capture="environment"
                    className="hidden" 
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] text-slate-500 uppercase font-bold block">Food Name (Optional)</label>
                  <input
                    type="text"
                    value={aiPhotoData.name}
                    onChange={(e) => setAIPhotoData({ ...aiPhotoData, name: e.target.value })}
                    placeholder="e.g. Beef Noodle Soup"
                    className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 ring-emerald-500/50 placeholder:text-slate-700"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] text-slate-500 uppercase font-bold block">Source</label>
                  <div className="flex gap-2">
                    {(['homemade', 'restaurant'] as const).map(s => (
                      <button
                        key={s}
                        onClick={() => setAIPhotoData({ ...aiPhotoData, source: s })}
                        className={`flex-1 py-2 rounded-lg text-xs font-bold border transition-all ${
                          aiPhotoData.source === s 
                            ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400' 
                            : 'bg-slate-950 border-white/10 text-slate-500'
                        }`}
                      >
                        {s.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                <button 
                  onClick={handleAIPhotoAnalysis} 
                  disabled={isAIAnalyzing || !aiPhotoData.image} 
                  className="w-full bg-emerald-600 text-white font-bold py-3 rounded-xl flex items-center justify-center gap-2 hover:bg-emerald-500 disabled:opacity-50 text-sm shadow-[0_0_15px_rgba(16,185,129,0.2)]"
                >
                  {isAIAnalyzing ? (
                    <><Loader2 size={16} className="animate-spin" /> ANALYZING...</>
                  ) : (
                    <><Sparkles size={16} /> CALCULATE NUTRITION</>
                  )}
                </button>
              </div>
            )}

            {/* Manual Add Form */}
            {showManualAdd && (
              <div className="bg-slate-900/60 border border-emerald-500/20 rounded-2xl p-4 space-y-3">
                <h3 className="font-game text-sm text-emerald-400">MANUAL ENTRY</h3>
                <input
                  type="text"
                  value={manualFood.name}
                  onChange={(e) => setManualFood({ ...manualFood, name: e.target.value })}
                  placeholder="Food name *"
                  className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 ring-emerald-500/50 placeholder:text-slate-500"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input type="number" value={manualFood.calories} onChange={(e) => setManualFood({ ...manualFood, calories: e.target.value })} placeholder="Calories *" className="bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 ring-emerald-500/50 placeholder:text-slate-500" />
                  <input type="number" value={manualFood.protein} onChange={(e) => setManualFood({ ...manualFood, protein: e.target.value })} placeholder="Protein (g)" className="bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 ring-emerald-500/50 placeholder:text-slate-500" />
                  <input type="number" value={manualFood.carbs} onChange={(e) => setManualFood({ ...manualFood, carbs: e.target.value })} placeholder="Carbs (g)" className="bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 ring-emerald-500/50 placeholder:text-slate-500" />
                  <input type="number" value={manualFood.fat} onChange={(e) => setManualFood({ ...manualFood, fat: e.target.value })} placeholder="Fat (g)" className="bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 ring-emerald-500/50 placeholder:text-slate-500" />
                </div>
                <input type="text" value={manualFood.servingSize} onChange={(e) => setManualFood({ ...manualFood, servingSize: e.target.value })} placeholder="Serving size (e.g. 100g)" className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 ring-emerald-500/50 placeholder:text-slate-500" />
                <button onClick={handleManualAdd} disabled={!manualFood.name || !manualFood.calories} className="w-full bg-emerald-600 text-white font-bold py-2.5 rounded-xl flex items-center justify-center gap-2 hover:bg-emerald-500 disabled:opacity-50 text-sm">
                  <Plus size={16} /> ADD FOOD
                </button>
              </div>
            )}

            {/* Saved Foods List */}
            {showSavedFoods && (
              <div className="bg-slate-900/60 border border-amber-500/20 rounded-2xl overflow-hidden">
                <div className="px-4 py-2.5 border-b border-white/5">
                  <h3 className="font-game text-sm text-amber-400">SAVED FOODS</h3>
                </div>
                {nutritionData.savedFoods.length > 0 ? (
                  [...nutritionData.savedFoods].sort((a, b) => b.timesUsed - a.timesUsed).map(food => (
                    <div key={food.id} className="px-3 py-2.5 flex items-center gap-3 border-b border-white/5 last:border-0">
                      <button onClick={() => addFromSaved(food)} className="flex-1 text-left hover:bg-slate-800/40 -mx-1 px-1 rounded transition-all">
                        <div className="text-sm text-white font-bold">{food.name}</div>
                        <div className="text-xs text-slate-400">{food.servingSize} | {food.calories} kcal | P:{food.protein}g C:{food.carbs}g F:{food.fat}g | used {food.timesUsed}x</div>
                      </button>
                      <button onClick={() => deleteSavedFood(food.id)} className="text-slate-600 hover:text-red-400 transition-colors p-1">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))
                ) : (
                  <div className="px-4 py-6 text-center text-slate-400 text-sm">No saved foods yet. Foods you add will appear here.</div>
                )}
              </div>
            )}

            {/* Nutrition History */}
            {showNutritionHistory && (
              <div className="bg-slate-900/60 border border-purple-500/20 rounded-2xl overflow-hidden">
                <div className="px-4 py-2.5 border-b border-white/5">
                  <h3 className="font-game text-sm text-purple-400">DAILY HISTORY</h3>
                </div>
                {nutritionData.dailyLogs.length > 0 ? (
                  nutritionData.dailyLogs.slice(0, 14).map(log => (
                    <div key={log.date} className="px-4 py-3 border-b border-white/5 last:border-0">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm font-bold text-white">{log.date === getTodayStr() ? 'TODAY' : log.date}</span>
                        {log.macroHit && <span className="text-xs bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded-full font-game">HIT!</span>}
                      </div>
                      <div className="flex gap-3 text-xs">
                        <span className="text-orange-400">{log.totalCalories} kcal</span>
                        <span className="text-red-400">P:{log.totalProtein}g</span>
                        <span className="text-blue-400">C:{log.totalCarbs}g</span>
                        <span className="text-yellow-400">F:{log.totalFat}g</span>
                        <span className="text-slate-500">{log.entries.length} items</span>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="px-4 py-6 text-center text-slate-400 text-sm">No nutrition data logged yet</div>
                )}
              </div>
            )}

            {/* Today's Food Log */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h3 className="font-game text-xs text-slate-400">TODAY'S LOG ({todayLog.entries.length} items)</h3>
                <span className="text-xs text-orange-400 font-bold">{todayLog.totalCalories} kcal</span>
              </div>
              {todayLog.entries.length > 0 ? todayLog.entries.map(entry => (
                <div key={entry.id} className="bg-slate-900/60 border border-white/10 rounded-xl p-3 flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                    entry.source === 'barcode' ? 'bg-cyan-500/20 text-cyan-400' :
                    entry.source === 'search' ? 'bg-blue-500/20 text-blue-400' :
                    entry.source === 'saved' ? 'bg-amber-500/20 text-amber-400' :
                    'bg-emerald-500/20 text-emerald-400'
                  }`}>
                    {entry.source === 'barcode' ? <ScanBarcode size={14} /> : entry.source === 'search' ? <Search size={14} /> : entry.source === 'saved' ? <Star size={14} /> : <Plus size={14} />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold text-white truncate">{entry.name}</div>
                    <div className="text-xs text-slate-400">
                      {entry.servingSize} x{entry.servings} | P:{Math.round(entry.protein * entry.servings)}g C:{Math.round(entry.carbs * entry.servings)}g F:{Math.round(entry.fat * entry.servings)}g
                    </div>
                  </div>
                  <span className="text-sm font-bold text-orange-400 shrink-0">{Math.round(entry.calories * entry.servings)}</span>
                  <button onClick={() => removeFoodEntry(entry.id)} className="text-slate-600 hover:text-red-400 transition-colors p-1 shrink-0">
                    <X size={14} />
                  </button>
                </div>
              )) : (
                <div className="text-center py-8 text-slate-400 text-sm">
                  No food logged today. Scan, search, or manually add food above.
                </div>
              )}
            </div>

            {/* 食材選擇器 — 從食物庫挑食材加入食譜 */}
            {showIngredientPicker && (
              <div className="fixed inset-0 bg-black/70 z-[700] flex items-center justify-center p-4" onClick={() => setShowIngredientPicker(false)}>
                <div className="bg-slate-900 border border-white/10 rounded-2xl p-5 w-full max-w-sm max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-game text-base text-emerald-300 flex items-center gap-1.5"><Utensils size={16} /> 從食物庫加入</h3>
                    <button onClick={() => setShowIngredientPicker(false)} className="text-slate-500 hover:text-white"><X size={20} /></button>
                  </div>

                  <input
                    type="text"
                    value={ingredientSearch}
                    onChange={e => setIngredientSearch(e.target.value)}
                    placeholder="搜尋食材…"
                    className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500/40 mb-3"
                  />

                  {nutritionData.savedFoods.length === 0 ? (
                    <div className="text-center py-6 space-y-3">
                      <p className="text-sm text-slate-400">食物庫還沒有食材。</p>
                      <button
                        onClick={() => { seedRecipeFromFixedMeals(); setShowIngredientPicker(false); }}
                        className="w-full text-xs font-game py-2 rounded-lg bg-violet-500/15 border border-violet-500/30 text-violet-300 hover:bg-violet-500/25 transition-all"
                      >載入我的固定兩餐食材</button>
                      <p className="text-[11px] text-slate-600">或用上方的條碼 / 搜尋 / 手動新增，存進食物庫後即可挑選。</p>
                    </div>
                  ) : (
                    <div className="overflow-y-auto space-y-1.5 pr-1">
                      {nutritionData.savedFoods
                        .filter(f => f.name.toLowerCase().includes(ingredientSearch.toLowerCase()))
                        .map(f => {
                          const chosen = (nutritionData.recipeIngredients ?? []).some(r => r.savedFoodId === f.id);
                          return (
                            <button
                              key={f.id}
                              disabled={chosen}
                              onClick={() => addRecipeIngredient(f)}
                              className={`w-full text-left rounded-xl px-3 py-2 border transition-all ${
                                chosen
                                  ? 'bg-emerald-500/10 border-emerald-500/30 opacity-60 cursor-default'
                                  : 'bg-slate-800/50 border-white/5 hover:border-emerald-500/40'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm text-white truncate">{f.name}</span>
                                {chosen
                                  ? <span className="text-[10px] text-emerald-400 shrink-0 font-game">已加入</span>
                                  : <Plus size={14} className="text-slate-500 shrink-0" />}
                              </div>
                              <div className="text-[10px] text-slate-500 tabular-nums">
                                {f.servingSize} · {Math.round(f.calories)}kcal P{Math.round(f.protein)} C{Math.round(f.carbs)} F{Math.round(f.fat)}
                              </div>
                            </button>
                          );
                        })}
                    </div>
                  )}

                  {nutritionData.savedFoods.length > 0 && (
                    <button
                      onClick={seedRecipeFromFixedMeals}
                      className="mt-3 w-full text-xs font-game py-2 rounded-lg bg-violet-500/10 border border-violet-500/30 text-violet-300 hover:bg-violet-500/20 transition-all shrink-0"
                    >+ 載入我的固定兩餐食材</button>
                  )}

                  {/* 即時預覽：加入食材後份量會立刻重算，但彈窗蓋住卡片，
                      所以在這裡直接顯示目前解出的合計，並提供離開按鈕。 */}
                  {solvedRecipe && (
                    <div className="mt-3 pt-3 border-t border-white/10 shrink-0 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">食譜共 <span className="text-white font-bold">{solvedRecipe.items.length}</span> 樣 · 已自動重算</span>
                      </div>
                      <div className="grid grid-cols-4 gap-1 text-center">
                        {([
                          { label: 'KCAL', val: solvedRecipe.total.cal, tgt: solvedRecipe.target.cal, floor: false },
                          { label: 'P', val: solvedRecipe.total.p, tgt: solvedRecipe.target.p, floor: true },
                          { label: 'C', val: solvedRecipe.total.c, tgt: solvedRecipe.target.c, floor: false },
                          { label: 'F', val: solvedRecipe.total.f, tgt: solvedRecipe.target.f, floor: false },
                        ] as const).map(m => {
                          const dev = m.tgt > 0 ? (m.val - m.tgt) / m.tgt : 0;
                          const ok = m.floor ? m.val >= m.tgt * 0.98 : Math.abs(dev) <= 0.1;
                          const color = ok ? 'text-emerald-400' : Math.abs(dev) <= 0.2 ? 'text-amber-400' : 'text-rose-400';
                          return (
                            <div key={m.label} className="bg-slate-800/50 rounded py-1">
                              <div className="text-[9px] text-slate-500 font-game">{m.label}</div>
                              <div className={`text-xs font-bold ${color}`}>{Math.round(m.val)}</div>
                              <div className="text-[9px] text-slate-600">/{Math.round(m.tgt)}</div>
                            </div>
                          );
                        })}
                      </div>
                      <button
                        onClick={() => setShowIngredientPicker(false)}
                        className="w-full py-2 bg-emerald-500 hover:bg-emerald-400 text-black text-sm font-bold rounded-xl transition-all"
                      >完成 · 查看每樣幾克</button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Macro Target Settings Modal */}
            {showMacroSettings && (
              <div className="bg-slate-900/80 border border-amber-500/30 rounded-2xl p-4 space-y-3">
                <h3 className="font-game text-base text-amber-400">MACRO TARGETS (DAILY RANGE)</h3>
                <p className="text-xs text-slate-400">Set min-max ranges. Hit all 4 within range to earn +25% XP buff for 12 hours. Auto-synced targets use ±5% of the plan.</p>
                {currentPlan && nutritionData.macroTargets && (
                  <button
                    onClick={handleResyncMacrosFromPlan}
                    className="w-full bg-slate-800 text-emerald-400 font-bold py-2 rounded-xl border border-emerald-500/30 text-xs hover:bg-slate-700 flex items-center justify-center gap-1.5"
                  >
                    <RefreshCw size={12} /> RESET TO PLAN (±5%)
                  </button>
                )}
                {([
                  { key: 'calories' as const, label: 'Calories (kcal)', color: 'ring-orange-500/50' },
                  { key: 'protein' as const, label: 'Protein (g)', color: 'ring-red-500/50' },
                  { key: 'carbs' as const, label: 'Carbs (g)', color: 'ring-blue-500/50' },
                  { key: 'fat' as const, label: 'Fat (g)', color: 'ring-yellow-500/50' },
                ]).map(({ key, label, color }) => (
                  <div key={key}>
                    <label className="text-xs text-slate-400 uppercase font-bold block mb-1">{label}</label>
                    <div className="flex gap-2 items-center">
                      <input
                        type="number"
                        value={macroForm[key].min}
                        onChange={(e) => setMacroForm({ ...macroForm, [key]: { ...macroForm[key], min: parseInt(e.target.value) || 0 } })}
                        className={`flex-1 bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 ${color}`}
                        placeholder="Min"
                      />
                      <span className="text-slate-500 text-xs">to</span>
                      <input
                        type="number"
                        value={macroForm[key].max}
                        onChange={(e) => setMacroForm({ ...macroForm, [key]: { ...macroForm[key], max: parseInt(e.target.value) || 0 } })}
                        className={`flex-1 bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 ${color}`}
                        placeholder="Max"
                      />
                    </div>
                  </div>
                ))}
                <div className="flex gap-2">
                  <button onClick={() => setShowMacroSettings(false)} className="flex-1 bg-slate-800 text-slate-400 font-bold py-2.5 rounded-xl text-sm hover:bg-slate-700">CANCEL</button>
                  <button onClick={handleSaveMacros} className="flex-1 bg-amber-600 text-white font-bold py-2.5 rounded-xl text-sm hover:bg-amber-500">SAVE TARGETS</button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ===== BODY LOG TAB ===== */}
        {activeTab === 'logs' && (
          <div className="space-y-4">
            {/* Add New Log */}
            <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-4 space-y-3">
              <h3 className="font-game text-base text-emerald-400">LOG TODAY'S DATA</h3>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-xs text-slate-500 uppercase font-bold block mb-1">Weight (kg) *</label>
                  <input
                    type="number"
                    value={logWeight}
                    onChange={(e) => setLogWeight(e.target.value)}
                    placeholder="70"
                    className="w-full bg-slate-950 border border-white/10 rounded-lg px-2 py-2 text-white text-sm focus:outline-none focus:ring-1 ring-emerald-500/50 placeholder:text-slate-700"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-500 uppercase font-bold block mb-1">Body Fat (%)</label>
                  <input
                    type="number"
                    value={logBodyFat}
                    onChange={(e) => setLogBodyFat(e.target.value)}
                    placeholder="15"
                    className="w-full bg-slate-950 border border-white/10 rounded-lg px-2 py-2 text-white text-sm focus:outline-none focus:ring-1 ring-emerald-500/50 placeholder:text-slate-700"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-500 uppercase font-bold block mb-1">Muscle (kg)</label>
                  <input
                    type="number"
                    value={logMuscleMass}
                    onChange={(e) => setLogMuscleMass(e.target.value)}
                    placeholder="55"
                    className="w-full bg-slate-950 border border-white/10 rounded-lg px-2 py-2 text-white text-sm focus:outline-none focus:ring-1 ring-emerald-500/50 placeholder:text-slate-700"
                  />
                </div>
              </div>
              <input
                type="text"
                value={logNotes}
                onChange={(e) => setLogNotes(e.target.value)}
                placeholder="Notes (optional)"
                className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 ring-emerald-500/50 placeholder:text-slate-500"
              />
              <button
                onClick={handleAddLog}
                disabled={!logWeight}
                className="w-full bg-emerald-600 text-white font-bold py-3 rounded-xl flex items-center justify-center gap-2 hover:bg-emerald-500 transition-all disabled:opacity-50 text-sm"
              >
                <Plus size={16} /> LOG DATA
              </button>
            </div>

            {/* Body Data Mini Chart */}
            {bodyLogs.length >= 1 && (
              <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-game text-base text-emerald-400">WEIGHT TREND</h3>
                  <span className="text-xs text-slate-500">
                    {bodyLogs.length === 1
                      ? `1 筆紀錄 · ${bodyLogs[0].weight}kg`
                      : `${bodyLogs.length} 筆 · 變化 ${(bodyLogs[0].weight - [...bodyLogs].reverse()[0].weight >= 0 ? '+' : '')}${(bodyLogs[0].weight - [...bodyLogs].reverse()[0].weight).toFixed(1)}kg`}
                  </span>
                </div>
                <div className="h-24 flex items-end gap-1">
                  {[...bodyLogs].reverse().slice(-14).map((log, i, arr) => {
                    const weights = arr.map(l => l.weight);
                    // For a single point, use a synthetic ±1kg range so the bar isn't max-height by default.
                    const min = arr.length === 1 ? log.weight - 1 : Math.min(...weights) - 1;
                    const max = arr.length === 1 ? log.weight + 1 : Math.max(...weights) + 1;
                    const range = max - min || 1;
                    const height = arr.length === 1 ? 50 : ((log.weight - min) / range) * 100;
                    return (
                      <div key={log.id} className="flex-1 flex flex-col items-center gap-1">
                        <div 
                          className="w-full bg-emerald-500/40 rounded-t-sm min-h-[2px] transition-all hover:bg-emerald-400/60"
                          style={{ height: `${Math.max(4, height)}%` }}
                          title={`${log.date}: ${log.weight}kg`}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="flex justify-between mt-1">
                  <span className="text-xs text-slate-400">
                    {[...bodyLogs].reverse().slice(-14)[0]?.date.slice(5)}
                  </span>
                  <span className="text-xs text-slate-400">
                    {bodyLogs[0]?.date.slice(5)}
                  </span>
                </div>
                {bodyLogs.length === 1 && (
                  <p className="text-xs text-slate-500 mt-2 italic">
                    第一筆紀錄。下次量測後會看到趨勢線。
                  </p>
                )}
              </div>
            )}

            {/* Analyze Button */}
            {bodyLogs.length >= 2 && (
              <button
                onClick={handleAnalyze}
                disabled={isAnalyzing}
                className="w-full bg-purple-600 text-white font-bold py-4 rounded-xl flex items-center justify-center gap-2 hover:bg-purple-500 transition-all shadow-[0_0_20px_rgba(147,51,234,0.3)] disabled:opacity-50"
              >
                {isAnalyzing ? (
                  <><Loader2 size={18} className="animate-spin" /> AI ANALYZING...</>
                ) : (
                  <><TrendingUp size={18} /> ANALYZE PROGRESS & ADJUST PLAN</>
                )}
              </button>
            )}

            {/* Analysis Result */}
            {analysisResult && (
              <div className="bg-purple-500/5 border border-purple-500/20 rounded-2xl p-4 space-y-3">
                <h3 className="font-game text-base text-purple-400 flex items-center gap-2">
                  <Sparkles size={14} /> AI ANALYSIS
                </h3>
                <p className="text-sm text-purple-200 leading-relaxed">{analysisResult.analysis}</p>
                {analysisResult.suggestedChanges.length > 0 && (
                  <div className="space-y-1">
                    <h4 className="text-xs text-purple-400 font-game">SUGGESTED CHANGES:</h4>
                    {analysisResult.suggestedChanges.map((change, i) => (
                      <div key={i} className="flex items-start gap-2 text-xs text-purple-200">
                        <ChevronRight size={12} className="mt-0.5 text-purple-500 shrink-0" />
                        {change}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* History */}
            <div className="space-y-2">
              <h3 className="font-game text-sm text-slate-300 px-1">HISTORY</h3>
              {bodyLogs.length > 0 ? bodyLogs.map(log => (
                <div key={log.id} className="bg-slate-900/60 border border-white/10 rounded-xl p-3 flex items-center gap-3">
                  <div className="w-8 h-8 bg-emerald-500/10 border border-emerald-500/20 rounded-full flex items-center justify-center">
                    <Scale size={14} className="text-emerald-400" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white">{log.weight} kg</span>
                      {log.bodyFat && <span className="text-xs text-yellow-400">{log.bodyFat}% BF</span>}
                      {log.muscleMass && <span className="text-xs text-blue-400">{log.muscleMass}kg muscle</span>}
                    </div>
                    <div className="text-xs text-slate-400">{log.date}{log.notes ? ` — ${log.notes}` : ''}</div>
                  </div>
                </div>
              )) : (
                <div className="text-center py-8 text-slate-400 text-sm">
                  No body data logged yet
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
