import { EmergencyContact } from '../types';

export const EMERGENCY_CONTACTS: EmergencyContact[] = [
  {
    id: 'davao-911',
    name: 'Davao City Central 911 (All Emergencies)',
    agency: 'Central 911 Davao City',
    phoneNumber: '911',
    altPhone: '(082) 296-1433',
    category: 'davao_911',
    description: 'Police, Medical, Fire, Search & Rescue for entire Davao City. Free call from any phone.',
    isQuickDial: true
  },
  {
    id: 'cdrrmo-davao',
    name: 'Davao City Disaster Risk Reduction & Management (CDRRMO)',
    agency: 'City Government of Davao',
    phoneNumber: '(082) 295-2387',
    altPhone: '(082) 224-2535',
    category: 'davao_911',
    description: 'Flood advisories, earthquake response, typhoon monitoring, and disaster operations. (Also: (082) 285-8984)',
    isQuickDial: true
  },
  {
    id: 'dcpo-police',
    name: 'Davao City Police Office (DCPO Headquarters)',
    agency: 'Philippine National Police - Region 11',
    phoneNumber: '(082) 224-1313',
    altPhone: '0998-598-7054',
    category: 'police',
    description: 'Camp Captain Domingo E. Leonor, San Pedro St. (Also: (082) 227-5777 / 0925-823-3276)',
    isQuickDial: true
  },
  {
    id: 'police-san-pedro',
    name: 'San Pedro Police Station (PS2 - Downtown)',
    agency: 'DCPO',
    phoneNumber: '(082) 226-4835',
    altPhone: '0998-598-7057',
    category: 'police',
    description: 'Coverage: AdDU Jacinto, UM Bolton, UIC Bonifacio, DDC, Aldevinco, Roxas Night Market. (Also: (082) 221-1261)',
    isQuickDial: false
  },
  {
    id: 'police-talomo',
    name: 'Talomo Police Station (PS3 - Matina/Bangkal)',
    agency: 'DCPO',
    phoneNumber: '(082) 297-1598',
    altPhone: '0998-598-7059',
    category: 'police',
    description: 'Coverage: AdDU Matina, UM Matina, MCM Mapúa, Matina Crossing, Bangkal, Puan. (Also: 0919-443-9634)',
    isQuickDial: false
  },
  {
    id: 'police-sta-ana',
    name: 'Sta. Ana Police Station (PS1 - Obrero/Agdao)',
    agency: 'DCPO',
    phoneNumber: '(082) 233-4884',
    altPhone: '0998-598-7055',
    category: 'police',
    description: 'Coverage: USEP Obrero, San Pedro College (SPC), HCDC, GMall Bajada, Agdao.',
    isQuickDial: false
  },
  {
    id: 'kean-gabriel-cswdo',
    name: 'Kean Gabriel Hotline (Child & Youth Protection)',
    agency: 'CSWDO Davao',
    phoneNumber: '0908-818-4444',
    category: 'police',
    description: '24/7 Quick Response Team for child abuse, youth distress, and domestic protection.',
    isQuickDial: true
  },
  {
    id: 'coast-guard-davao',
    name: 'Philippine Coast Guard - Davao Station',
    agency: 'PCG Davao',
    phoneNumber: '(082) 235-0002',
    altPhone: '0908-971-4322',
    category: 'police',
    description: 'Sta. Ana Wharf coastal search & rescue, Samal ferry, and maritime emergencies. (Also: (082) 227-8537)',
    isQuickDial: false
  },
  {
    id: 'spmc-hospital',
    name: 'Southern Philippines Medical Center (SPMC Emergency)',
    agency: 'Department of Health Hospital',
    phoneNumber: '(082) 227-2731',
    altPhone: '(082) 221-7029',
    category: 'medical',
    description: 'Main tertiary public hospital & Level 3 trauma center in Davao City. Located in Bajada.',
    isQuickDial: true
  },
  {
    id: 'ddh-hospital',
    name: 'Davao Doctors Hospital Emergency Room',
    agency: 'Private Hospital',
    phoneNumber: '(082) 222-8000',
    altPhone: '(082) 221-2101',
    category: 'medical',
    description: '118 E. Quirino Ave., Poblacion. Adjacent to Davao Doctors College.',
    isQuickDial: false
  },
  {
    id: 'red-cross-davao',
    name: 'Philippine Red Cross - Davao City Chapter',
    agency: 'Philippine Red Cross',
    phoneNumber: '(082) 227-6650',
    altPhone: '143',
    category: 'medical',
    description: 'Blood bank, first aid dispatch, and ambulance emergency assistance. (Also: (082) 321-1282 / 0961-710-8218)',
    isQuickDial: true
  },
  {
    id: 'ncmh-crisis',
    name: 'National Center for Mental Health (24/7 Crisis Hotline)',
    agency: 'DOH / NCMH',
    phoneNumber: '1553',
    altPhone: '0919-057-1553',
    category: 'medical',
    description: 'Free 24/7 confidential mental health crisis & emotional support. (Globe: 0917-899-8727)',
    isQuickDial: true
  },
  {
    id: 'cttmo-traffic',
    name: 'City Transport & Traffic Management Office (CTTMO)',
    agency: 'CTTMO Davao',
    phoneNumber: '(082) 298-3602',
    altPhone: '0960-867-9384',
    category: 'national',
    description: 'Traffic assistance, road obstructions, and commuter inquiries. (Also: (082) 301-1313 / Globe: 0995-421-3525)',
    isQuickDial: false
  },
  {
    id: 'ltfrb-xi',
    name: 'LTFRB Region XI (Student Fare & Commuter Complaints)',
    agency: 'LTFRB Davao',
    phoneNumber: '(082) 297-3374',
    altPhone: '(082) 297-2525',
    category: 'national',
    description: 'Report refused RA 11314 20% student discounts, overcharging, or PUJ driver violations.',
    isQuickDial: false
  },
  {
    id: 'davao-city-hall',
    name: 'Davao City Hall Public Assistance & Trunkline',
    agency: 'City Government of Davao',
    phoneNumber: '(082) 241-1000',
    category: 'national',
    description: 'Official Davao City Government public assistance, directory, and LGU referral desk.',
    isQuickDial: false
  },
  {
    id: 'dlpc-emergency',
    name: 'Davao Light & Power Co. (DLPC 24/7 Power Desk)',
    agency: 'Davao Light',
    phoneNumber: '(082) 229-3572',
    altPhone: '0919-056-3572',
    category: 'national',
    description: 'Report power outages, downed lines, sparking transformers near student housing/campuses.',
    isQuickDial: false
  },
  {
    id: 'dcwd-water',
    name: 'Davao City Water District (DCWD 24/7 Call Center)',
    agency: 'DCWD',
    phoneNumber: '(082) 235-3293',
    altPhone: '(082) 244-6767',
    category: 'national',
    description: 'Emergency water interruption advisory and water leak reports. (SMS: 0927-798-8966)',
    isQuickDial: false
  }
];
