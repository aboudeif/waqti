import { CalculationMethod, type CalculationParameters } from 'adhan'

/**
 * Prayer calculation methods (doc 03 §7, FR-D4). Every method adhan-js
 * exposes is listed; the UI names map to CalculationMethod.*() factories.
 * Default: Egyptian General Authority of Survey (Fajr 19.5°, Isha 17.5°).
 */

export const DEFAULT_METHOD_ID = 'egyptian'

export interface PrayerMethod {
  id: string
  name_en: string
  name_ar: string
  params: () => CalculationParameters
}

export const PRAYER_METHODS: PrayerMethod[] = [
  {
    id: 'egyptian',
    name_en: 'Egyptian General Authority of Survey',
    name_ar: 'الهيئة المصرية العامة للمساحة',
    params: () => CalculationMethod.Egyptian(),
  },
  {
    id: 'muslim-world-league',
    name_en: 'Muslim World League',
    name_ar: 'رابطة العالم الإسلامي',
    params: () => CalculationMethod.MuslimWorldLeague(),
  },
  {
    id: 'north-america',
    name_en: 'North America (ISNA)',
    name_ar: 'أمريكا الشمالية (ISNA)',
    params: () => CalculationMethod.NorthAmerica(),
  },
  {
    id: 'karachi',
    name_en: 'University of Islamic Sciences, Karachi',
    name_ar: 'جامعة العلوم الإسلامية، كراتشي',
    params: () => CalculationMethod.Karachi(),
  },
  {
    id: 'umm-al-qura',
    name_en: 'Umm Al-Qura University, Makkah',
    name_ar: 'جامعة أم القرى، مكة المكرمة',
    params: () => CalculationMethod.UmmAlQura(),
  },
  {
    id: 'dubai',
    name_en: 'Dubai',
    name_ar: 'دبي',
    params: () => CalculationMethod.Dubai(),
  },
  {
    id: 'kuwait',
    name_en: 'Kuwait',
    name_ar: 'الكويت',
    params: () => CalculationMethod.Kuwait(),
  },
  {
    id: 'qatar',
    name_en: 'Qatar',
    name_ar: 'قطر',
    params: () => CalculationMethod.Qatar(),
  },
  {
    id: 'singapore',
    name_en: 'Singapore',
    name_ar: 'سنغافورة',
    params: () => CalculationMethod.Singapore(),
  },
  {
    id: 'turkey',
    name_en: 'Turkey (Diyanet)',
    name_ar: 'تركيا (رئاسة الشؤون الدينية)',
    params: () => CalculationMethod.Turkey(),
  },
  {
    id: 'tehran',
    name_en: 'Institute of Geophysics, University of Tehran',
    name_ar: 'معهد الجيوفيزياء، جامعة طهران',
    params: () => CalculationMethod.Tehran(),
  },
  {
    id: 'moonsighting-committee',
    name_en: 'Moonsighting Committee',
    name_ar: 'لجنة رؤية الهلال',
    params: () => CalculationMethod.MoonsightingCommittee(),
  },
  {
    id: 'other',
    name_en: 'Other',
    name_ar: 'أخرى',
    params: () => CalculationMethod.Other(),
  },
]

export function getMethod(methodId: string): PrayerMethod | undefined {
  return PRAYER_METHODS.find((m) => m.id === methodId)
}

export function getMethodOrDefault(methodId: string | undefined): PrayerMethod {
  return (
    (methodId ? getMethod(methodId) : undefined) ??
    getMethod(DEFAULT_METHOD_ID)!
  )
}

/** Calculation parameters for a method id; falls back to Egyptian for unknown ids. */
export function getMethodParams(
  methodId: string | undefined,
): CalculationParameters {
  return getMethodOrDefault(methodId).params()
}

export function methodDisplayName(
  method: PrayerMethod,
  language: string,
): string {
  return language === 'ar' ? method.name_ar : method.name_en
}
