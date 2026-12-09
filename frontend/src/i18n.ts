import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const saved = localStorage.getItem('nyay-language');
void i18n.use(initReactI18next).init({
  lng: saved === 'hi' ? 'hi' : 'en',
  fallbackLng: 'en',
  resources: {
    en: { translation: {
      diary: 'Diary', clients: 'Clients', cases: 'Cases', more: 'More', today: 'Today',
      yesterday: 'Yesterday', tomorrow: 'Tomorrow', noHearings: 'No hearings on this date.',
      addClient: 'Add client', addCase: 'Add case', importCnr: 'Import using CNR number',
      manualCase: 'Enter details myself', settings: 'Settings', login: 'Sign in',
      register: 'Register', email: 'Email', password: 'Password', name: 'Name',
      save: 'Save', remove: 'Remove', search: 'Search', logout: 'Log out',
      language: 'Language', english: 'English', hindi: 'हिन्दी', noInternet: 'No internet connection.',
      logoutSafety: 'You were logged out for safety. Please log in again.',
    } },
    hi: { translation: {
      diary: 'डायरी', clients: 'मुवक्किल', cases: 'मामले', more: 'और', today: 'आज',
      yesterday: 'कल', tomorrow: 'कल', noHearings: 'इस तारीख को कोई सुनवाई नहीं है।',
      addClient: 'मुवक्किल जोड़ें', addCase: 'मामला जोड़ें', importCnr: 'CNR से आयात करें',
      manualCase: 'खुद विवरण भरें', settings: 'सेटिंग', login: 'साइन इन',
      register: 'पंजीकरण', email: 'ईमेल', password: 'पासवर्ड', name: 'नाम',
      save: 'सेव करें', remove: 'हटाएं', search: 'खोजें', logout: 'लॉग आउट',
      language: 'भाषा', english: 'English', hindi: 'हिन्दी', noInternet: 'इंटरनेट नहीं है।',
      logoutSafety: 'सुरक्षा के लिए लॉग आउट कर दिया गया। कृपया फिर लॉग इन करें।',
    } },
  },
});

export function setLanguage(language: 'en' | 'hi') {
  localStorage.setItem('nyay-language', language);
  void i18n.changeLanguage(language);
}

export default i18n;
