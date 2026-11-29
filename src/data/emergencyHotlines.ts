import { EmergencyContact } from '../types';

export const EMERGENCY_CONTACTS: EmergencyContact[] = [
  {
    id: 'davao-911',
    name: 'Davao City Central 911 (All Emergencies)',
    agency: 'Central 911 Davao',
    phoneNumber: '911',
    altPhone: '(082) 296-1433',
    category: 'davao_911',
    description: 'Police, Medical, Fire, Search & Rescue across Davao City. Free call from any phone.',
    isQuickDial: true
  },
  {
    id: 'cdrrmo-davao',
    name: 'Davao City Disaster Risk Reduction & Management (CDRRMO)',
    agency: 'CDRRMO Davao',
    phoneNumber: '(082) 295-2387',
    altPhone: '(082) 224-2535',
    category: 'davao_911',
    description: 'Flood advisories, earthquake response, typhoon alerts & class suspension operations. (Also: (082) 285-8984)',
    isQuickDial: true
  },
  {
    id: 'bfp-davao-fire',
    name: 'Bureau of Fire Protection - Davao City Fire District',
    agency: 'BFP Davao',
    phoneNumber: '(082) 221-0110',
    altPhone: '0953-872-5411',
    category: 'davao_911',
    description: 'Dorm, boarding house, and campus fire emergencies. (Also: (082) 299-5406 or dial 911)',
    isQuickDial: true
  },
  {
    id: 'dcpo-police',
    name: 'Davao City Police Office (DCPO Headquarters)',
    agency: 'DCPO Davao',
    phoneNumber: '(082) 224-1313',
    altPhone: '0998-598-7054',
    category: 'police',
    description: 'Camp Captain Domingo E. Leonor, San Pedro St. (Also: (082) 227-5777 / 0925-823-3276)',
    isQuickDial: true
  },
  {
    id: 'police-san-pedro',
    name: 'San Pedro Police Station (PS2 - Downtown)',
    agency: 'DCPO PS2',
    phoneNumber: '(082) 226-4835',
    altPhone: '0998-598-7057',
    category: 'police',
    description: 'Campuses: AdDU Jacinto, UM Bolton, UIC, DDC, Roxas Night Market. (Also: (082) 221-1261)',
    isQuickDial: false
  },
  {
    id: 'police-talomo',
    name: 'Talomo Police Station (PS3 - Matina / Bangkal)',
    agency: 'DCPO PS3',
    phoneNumber: '(082) 297-1598',
    altPhone: '0998-598-7059',
    category: 'police',
    description: 'Campuses: AdDU Matina, UM Matina, Mapúa MCM, PWC, Bangkal. (Also: 0919-443-9634)',
    isQuickDial: false
  },
  {
    id: 'police-sta-ana',
    name: 'Sta. Ana Police Station (PS1 - Obrero / Agdao)',
    agency: 'DCPO PS1',
    phoneNumber: '(082) 233-4884',
    altPhone: '0998-598-7055',
    category: 'police',
    description: 'Campuses: USeP Obrero, San Pedro College (SPC), HCDC, AISAT.',
    isQuickDial: false
  },
  {
    id: 'police-bajada',
    name: 'Bajada Police Station (PS18 - Bajada)',
    agency: 'DCPO PS18',
    phoneNumber: '(082) 282-0302',
    altPhone: '0969-191-4296',
    category: 'police',
    description: 'Campuses: DMSF, PCT, Assumption Cabaguio, SPMC & Abreeza belt.',
    isQuickDial: false
  },
  {
    id: 'police-tugbok',
    name: 'Tugbok Police Station (PS9 - Mintal / Tugbok)',
    agency: 'DCPO PS9',
    phoneNumber: '(082) 293-1177',
    altPhone: '0998-598-7072',
    category: 'police',
    description: 'Campuses: UP Mindanao, City College of Davao (CCD), Holy Child Mintal. (Also: 0908-227-7648)',
    isQuickDial: false
  },
  {
    id: 'kean-gabriel-cswdo',
    name: 'Kean Gabriel Hotline (Child & Youth Protection)',
    agency: 'CSWDO Davao',
    phoneNumber: '0908-818-4444',
    category: 'police',
    description: 'Davao 24/7 Quick Response Team for SHS/youth protection, abuse & domestic distress.',
    isQuickDial: true
  },
  {
    id: 'pnp-racu-11',
    name: 'PNP Regional Anti-Cybercrime Unit 11 (RACU 11 Davao)',
    agency: 'PNP ACG XI',
    phoneNumber: '0908-894-9560',
    altPhone: '0998-598-8108',
    category: 'police',
    description: 'Davao Cyber Response Team for student cyberbullying, sextortion, account hijacking & online scams. (Also: 0946-764-6443)',
    isQuickDial: false
  },
  {
    id: 'spmc-hospital',
    name: 'Southern Philippines Medical Center (SPMC Emergency)',
    agency: 'SPMC Davao',
    phoneNumber: '(082) 227-2731',
    altPhone: '(082) 221-7029',
    category: 'medical',
    description: 'Main tertiary public hospital & Level 3 trauma ER in Bajada, Davao City.',
    isQuickDial: true
  },
  {
    id: 'spmc-ipbm-crisis',
    name: 'SPMC-IPBM Davao Mental Health Crisis Hotline',
    agency: 'SPMC IPBM',
    phoneNumber: '(082) 227-1513',
    altPhone: '0947-388-5431',
    category: 'medical',
    description: 'Davao crisis counseling & suicide prevention (Daily 8AM–10PM; Globe: 0945-292-2333) + 24/7 Psychiatric ER.',
    isQuickDial: true
  },
  {
    id: 'spmc-wcpu',
    name: 'SPMC Women & Children Protection Unit (WCPU / VAWC)',
    agency: 'SPMC WCPU',
    phoneNumber: '0919-517-4832',
    altPhone: '(082) 227-2731',
    category: 'medical',
    description: 'Davao medical, psychological & legal support for harassment, sexual assault & abuse.',
    isQuickDial: true
  },
  {
    id: 'ddh-hospital',
    name: 'Davao Doctors Hospital Emergency Room',
    agency: 'DDH Davao',
    phoneNumber: '(082) 222-8000',
    altPhone: '(082) 221-2101',
    category: 'medical',
    description: '118 E. Quirino Ave., Poblacion. Adjacent to Davao Doctors College.',
    isQuickDial: false
  },
  {
    id: 'red-cross-davao',
    name: 'Philippine Red Cross - Davao City Chapter',
    agency: 'Red Cross Davao',
    phoneNumber: '(082) 227-6650',
    altPhone: '(082) 321-1282',
    category: 'medical',
    description: 'M. Roxas Ave. blood bank, first aid & student ambulance dispatch. (Also: (082) 224-0217 / 0961-710-8218)',
    isQuickDial: true
  },
  {
    id: 'campus-addu',
    name: 'Ateneo de Davao University (AdDU)',
    agency: 'AdDU Campus',
    phoneNumber: '(082) 221-2411',
    category: 'campus',
    description: 'Jacinto & Matina campuses; campus security & clinic via operator (Security locals: 8209–8211).',
    isQuickDial: false
  },
  {
    id: 'campus-um',
    name: 'University of Mindanao (UM Health Clinic & Campuses)',
    agency: 'UM Davao',
    phoneNumber: '(082) 221-0190',
    altPhone: '(082) 227-5456',
    category: 'campus',
    description: 'Center of Health Services Clinic (loc. 143) & Bolton Campus. Matina Campus: (082) 305-0645.',
    isQuickDial: false
  },
  {
    id: 'campus-usep',
    name: 'University of Southeastern Philippines (USeP Obrero)',
    agency: 'USeP Davao',
    phoneNumber: '(082) 227-8192',
    altPhone: '(082) 305-7769',
    category: 'campus',
    description: 'Obrero Main Campus administration, student support & campus health services.',
    isQuickDial: false
  },
  {
    id: 'campus-upmin',
    name: 'University of the Philippines Mindanao (UPMin)',
    agency: 'UP Mindanao',
    phoneNumber: '(082) 293-0258',
    category: 'campus',
    description: 'Mintal Campus Office of the Vice Chancellor for Administration & campus safety coordination.',
    isQuickDial: false
  },
  {
    id: 'campus-mcm',
    name: 'Mapúa Malayan Colleges Mindanao (Mapúa MCM)',
    agency: 'Mapúa MCM',
    phoneNumber: '0998-595-0024',
    altPhone: '0999-227-7493',
    category: 'campus',
    description: 'Center for Health Services & Wellness (Clinic) and student support line. (Also: 0968-402-0553)',
    isQuickDial: false
  },
  {
    id: 'campus-hcdc',
    name: 'Holy Cross of Davao College (HCDC)',
    agency: 'HCDC Davao',
    phoneNumber: '(082) 221-9071',
    altPhone: '0939-768-3600',
    category: 'campus',
    description: 'Safety & Security Office (loc. 655) & Gate Guards (locs. 125 / 132). Globe: 0945-600-4272.',
    isQuickDial: false
  },
  {
    id: 'campus-spc',
    name: 'San Pedro College (SPC Obrero)',
    agency: 'SPC Davao',
    phoneNumber: '(082) 224-1481',
    altPhone: '(082) 300-4524',
    category: 'campus',
    description: 'C. Guzman St., Obrero campus trunkline & Office of Student Affairs (OSA).',
    isQuickDial: false
  },
  {
    id: 'campus-uic',
    name: 'University of the Immaculate Conception (UIC)',
    agency: 'UIC Davao',
    phoneNumber: '(082) 221-8090',
    altPhone: '(082) 221-8144',
    category: 'campus',
    description: 'Father Selga & Bonifacio campuses main lines. (Also: (082) 227-3798)',
    isQuickDial: false
  },
  {
    id: 'campus-ddc',
    name: 'Davao Doctors College (DDC)',
    agency: 'DDC Davao',
    phoneNumber: '(082) 227-5972',
    category: 'campus',
    description: 'Gen. Malvar St. campus landline for student affairs and campus assistance.',
    isQuickDial: false
  },
  {
    id: 'campus-brokenshire',
    name: 'Brokenshire College (Madapo & Toril)',
    agency: 'Brokenshire',
    phoneNumber: '(082) 227-3538',
    altPhone: '0962-990-4974',
    category: 'campus',
    description: 'Madapo main campus & student desk. (Also: (082) 227-2105 / Toril: (082) 291-2556)',
    isQuickDial: false
  },
  {
    id: 'campus-lpu',
    name: 'Lyceum of the Philippines University - Davao (LPU)',
    agency: 'LPU Davao',
    phoneNumber: '(082) 228-5783',
    altPhone: '0917-709-4311',
    category: 'campus',
    description: 'C.P. Garcia Hwy, Buhangin campus landline and official mobile desk.',
    isQuickDial: false
  },
  {
    id: 'campus-pwc',
    name: "Philippine Women's College of Davao (PWC)",
    agency: 'PWC Davao',
    phoneNumber: '(082) 297-8035',
    altPhone: '0943-143-3993',
    category: 'campus',
    description: 'Juna Subd., Matina campus trunkline and student helpdesk. (Also: 0929-844-0244)',
    isQuickDial: false
  },
  {
    id: 'campus-acd',
    name: 'Assumption College of Davao (ACD)',
    agency: 'ACD Davao',
    phoneNumber: '(082) 225-0720',
    altPhone: '0951-460-4442',
    category: 'campus',
    description: 'J.P. Cabaguio Ave. campus trunkline. (College Dept: 0946-265-9164)',
    isQuickDial: false
  },
  {
    id: 'campus-dmma',
    name: 'DMMA College of Southern Philippines',
    agency: 'DMMA Davao',
    phoneNumber: '(082) 241-1356',
    altPhone: '0951-686-2863',
    category: 'campus',
    description: 'Tigatto Rd., Buhangin campus landline and mobile desk. (Also: (082) 241-1350)',
    isQuickDial: false
  },
  {
    id: 'campus-dmsf',
    name: 'Davao Medical School Foundation (DMSF)',
    agency: 'DMSF Davao',
    phoneNumber: '(082) 226-2344',
    altPhone: '(082) 224-3510',
    category: 'campus',
    description: 'Dr. A. Gahol Ave., Bajada campus trunklines. (Also: (082) 227-2783)',
    isQuickDial: false
  },
  {
    id: 'campus-ccd',
    name: 'City College of Davao (CCD)',
    agency: 'CCD Davao',
    phoneNumber: '(082) 308-3147',
    category: 'campus',
    description: 'Catalunan Pequeño / Mintal public city college administration & student support.',
    isQuickDial: false
  },
  {
    id: 'campus-dcc',
    name: 'Davao Central College (DCC Toril)',
    agency: 'DCC Toril',
    phoneNumber: '(082) 291-1882',
    altPhone: '0963-823-3765',
    category: 'campus',
    description: 'Juan Dela Cruz St., Toril campus trunkline and mobile support. (Also: (082) 296-9992)',
    isQuickDial: false
  },
  {
    id: 'cttmo-traffic',
    name: 'City Transport & Traffic Management Office (CTTMO)',
    agency: 'CTTMO Davao',
    phoneNumber: '(082) 298-3602',
    altPhone: '0960-867-9384',
    category: 'davao_utility',
    description: 'Davao traffic incidents, road obstructions & commuter inquiries. (Also: (082) 301-1313 / Globe: 0995-421-3525)',
    isQuickDial: false
  },
  {
    id: 'ltfrb-xi',
    name: 'LTFRB Region XI (Davao Student Fare Complaints)',
    agency: 'LTFRB Davao',
    phoneNumber: '(082) 297-3374',
    altPhone: '(082) 297-2525',
    category: 'davao_utility',
    description: 'Report refused RA 11314 20% student discounts, overcharging, or PUJ driver violations in Davao.',
    isQuickDial: false
  },
  {
    id: 'dlpc-emergency',
    name: 'Davao Light & Power Co. (DLPC 24/7 Power Desk)',
    agency: 'Davao Light',
    phoneNumber: '(082) 229-3572',
    altPhone: '0919-056-3572',
    category: 'davao_utility',
    description: 'Report power outages, downed lines, and sparking transformers near student dorms or campuses.',
    isQuickDial: false
  },
  {
    id: 'dcwd-water',
    name: 'Davao City Water District (DCWD 24/7 Call Center)',
    agency: 'DCWD Davao',
    phoneNumber: '(082) 235-3293',
    altPhone: '(082) 244-6767',
    category: 'davao_utility',
    description: 'Davao emergency water interruption advisory and leak reports. (SMS: 0927-798-8966)',
    isQuickDial: false
  }
];
