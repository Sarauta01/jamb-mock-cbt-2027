import type {
  Department,
  DepartmentSubjectCombination,
  ExaminationConfig,
  OptionLetter,
  QuestionFull,
  ReferenceBook,
  Subject,
  SystemSettings,
  Topic,
} from '../types/cbt.ts';

const SEED_ISO = '2026-12-01T00:00:00.000Z';
const VERIFIED_DATE = '2026-12-01';
const ACADEMIC_SESSION = '2026/2027';

export const SEED_SUBJECTS: Subject[] = [
  // 13 Existing Active Subjects with Published Practice Banks
  { id: 'eng', code: 'ENG', name: 'Use of English', isCompulsory: true, isActive: true, syllabusVerified: true, verificationStatus: 'active_bank', syllabusNote: 'Compulsory for all UTME candidates across every programme.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'mth', code: 'MTH', name: 'Mathematics', isCompulsory: false, isActive: true, syllabusVerified: true, verificationStatus: 'active_bank', syllabusNote: 'Standard JAMB UTME Mathematics syllabus.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'phy', code: 'PHY', name: 'Physics', isCompulsory: false, isActive: true, syllabusVerified: true, verificationStatus: 'active_bank', syllabusNote: 'Standard JAMB UTME Physics syllabus.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'chm', code: 'CHM', name: 'Chemistry', isCompulsory: false, isActive: true, syllabusVerified: true, verificationStatus: 'active_bank', syllabusNote: 'Standard JAMB UTME Chemistry syllabus.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'bio', code: 'BIO', name: 'Biology', isCompulsory: false, isActive: true, syllabusVerified: true, verificationStatus: 'active_bank', syllabusNote: 'Standard JAMB UTME Biology syllabus.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'eco', code: 'ECO', name: 'Economics', isCompulsory: false, isActive: true, syllabusVerified: true, verificationStatus: 'active_bank', syllabusNote: 'Standard JAMB UTME Economics syllabus.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'gov', code: 'GOV', name: 'Government', isCompulsory: false, isActive: true, syllabusVerified: true, verificationStatus: 'active_bank', syllabusNote: 'Standard JAMB UTME Government syllabus.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'lit', code: 'LIT', name: 'Literature in English', isCompulsory: false, isActive: true, syllabusVerified: true, verificationStatus: 'active_bank', syllabusNote: 'Standard JAMB UTME Literature in English syllabus.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'crs', code: 'CRS', name: 'Christian Religious Studies', isCompulsory: false, isActive: true, syllabusVerified: true, verificationStatus: 'active_bank', syllabusNote: 'Standard JAMB UTME Christian Religious Studies syllabus.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'com', code: 'COM', name: 'Commerce', isCompulsory: false, isActive: true, syllabusVerified: true, verificationStatus: 'active_bank', syllabusNote: 'Standard JAMB UTME Commerce syllabus.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'acc', code: 'ACC', name: 'Principles of Accounts', isCompulsory: false, isActive: true, syllabusVerified: true, verificationStatus: 'active_bank', syllabusNote: 'Standard JAMB UTME Principles of Accounts syllabus.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'agr', code: 'AGR', name: 'Agricultural Science', isCompulsory: false, isActive: true, syllabusVerified: true, verificationStatus: 'active_bank', syllabusNote: 'Standard JAMB UTME Agricultural Science syllabus.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'geo', code: 'GEO', name: 'Geography', isCompulsory: false, isActive: true, syllabusVerified: true, verificationStatus: 'active_bank', syllabusNote: 'Standard JAMB UTME Geography syllabus.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  // 12 Additional Official JAMB UTME Catalogue Entries (Inactive until verified & populated with 40+ questions)
  { id: 'arb', code: 'ARB', name: 'Arabic', isCompulsory: false, isActive: false, syllabusVerified: false, verificationStatus: 'pending_review', syllabusNote: 'Official JAMB syllabus subject. Kept inactive until question bank and syllabus review are completed.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'art', code: 'ART', name: 'Art', isCompulsory: false, isActive: false, syllabusVerified: false, verificationStatus: 'pending_review', syllabusNote: 'Official JAMB syllabus subject. Kept inactive until question bank and syllabus review are completed.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'cmp', code: 'CMP', name: 'Computer Studies', isCompulsory: false, isActive: false, syllabusVerified: false, verificationStatus: 'pending_review', syllabusNote: 'Official JAMB syllabus subject. Kept inactive until verified question bank reaches 40 published questions.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'fre', code: 'FRE', name: 'French', isCompulsory: false, isActive: false, syllabusVerified: false, verificationStatus: 'pending_review', syllabusNote: 'Official JAMB syllabus subject. Kept inactive until question bank and syllabus review are completed.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'hau', code: 'HAU', name: 'Hausa', isCompulsory: false, isActive: false, syllabusVerified: false, verificationStatus: 'pending_review', syllabusNote: 'Official JAMB syllabus subject. Kept inactive until question bank and syllabus review are completed.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'his', code: 'HIS', name: 'History', isCompulsory: false, isActive: false, syllabusVerified: false, verificationStatus: 'pending_review', syllabusNote: 'Official JAMB syllabus subject. Kept inactive until question bank and syllabus review are completed.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'hec', code: 'HEC', name: 'Home Economics', isCompulsory: false, isActive: false, syllabusVerified: false, verificationStatus: 'pending_review', syllabusNote: 'Official JAMB syllabus subject. Kept inactive until question bank and syllabus review are completed.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'igb', code: 'IGB', name: 'Igbo', isCompulsory: false, isActive: false, syllabusVerified: false, verificationStatus: 'pending_review', syllabusNote: 'Official JAMB syllabus subject. Kept inactive until question bank and syllabus review are completed.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'irs', code: 'IRS', name: 'Islamic Studies', isCompulsory: false, isActive: false, syllabusVerified: false, verificationStatus: 'pending_review', syllabusNote: 'Official JAMB syllabus subject. Kept inactive until question bank and syllabus review are completed.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'mus', code: 'MUS', name: 'Music', isCompulsory: false, isActive: false, syllabusVerified: false, verificationStatus: 'pending_review', syllabusNote: 'Official JAMB syllabus subject. Kept inactive until question bank and syllabus review are completed.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'phe', code: 'PHE', name: 'Physical and Health Education', isCompulsory: false, isActive: false, syllabusVerified: false, verificationStatus: 'pending_review', syllabusNote: 'Official JAMB syllabus subject. Kept inactive until question bank and syllabus review are completed.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'yor', code: 'YOR', name: 'Yoruba', isCompulsory: false, isActive: false, syllabusVerified: false, verificationStatus: 'pending_review', syllabusNote: 'Official JAMB syllabus subject. Kept inactive until question bank and syllabus review are completed.', createdAt: SEED_ISO, updatedAt: SEED_ISO },
];

export const SEED_TOPICS: Topic[] = [
  { id: 'top_eng_lexis', subjectId: 'eng', name: 'Lexis and Structure', subtopics: ['Synonyms', 'Antonyms', 'Idiomatic Expressions', 'Sentence Completion'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_eng_concord', subjectId: 'eng', name: 'Grammar and Concord', subtopics: ['Subject-Verb Agreement', 'Tenses & Conditionals', 'Prepositions', 'Question Tags'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_eng_oral', subjectId: 'eng', name: 'Oral Forms and Stress', subtopics: ['Vowel Sounds', 'Consonant Sounds', 'Word Stress', 'Emphatic Stress'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_eng_comp', subjectId: 'eng', name: 'Comprehension and Passage Analysis', subtopics: ['Main Ideas', 'Inference', 'Tone & Attitude', 'Vocabulary in Context'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_mth_alg', subjectId: 'mth', name: 'Algebra and Equations', subtopics: ['Linear Equations', 'Quadratics', 'Indices & Logarithms', 'Progressions'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_mth_geom', subjectId: 'mth', name: 'Geometry and Calculus', subtopics: ['Coordinate Geometry', 'Trigonometry', 'Differentiation', 'Integration'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_phy_mech', subjectId: 'phy', name: 'Mechanics and Waves', subtopics: ['Kinematics', 'Newtonian Dynamics', 'Work & Energy', 'Wave Motion'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_phy_elec', subjectId: 'phy', name: 'Electricity and Optics', subtopics: ['Current Electricity', 'Magnetism', 'Reflection & Refraction', 'Modern Physics'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_chm_phys', subjectId: 'chm', name: 'Physical Chemistry', subtopics: ['Stoichiometry', 'Gas Laws', 'Acids & Bases', 'Electrochemistry'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_chm_org', subjectId: 'chm', name: 'Inorganic and Organic Chemistry', subtopics: ['Periodic Table', 'Chemical Bonding', 'Hydrocarbons', 'Functional Groups'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_bio_cell', subjectId: 'bio', name: 'Cell Biology and Genetics', subtopics: ['Cell Structure', 'Cell Division', 'Mendelian Genetics', 'Evolution'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_bio_ecol', subjectId: 'bio', name: 'Ecology and Physiology', subtopics: ['Ecosystems', 'Nutrition', 'Transport Systems', 'Coordination'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_eco_micro', subjectId: 'eco', name: 'Microeconomics and Elasticity', subtopics: ['Demand & Supply', 'Elasticity', 'Market Structures', 'National Income'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_gov_const', subjectId: 'gov', name: 'Constitutionalism and Federalism', subtopics: ['Organs of Government', 'Nigerian Federalism', 'Political Parties', 'Foreign Policy'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_lit_dev', subjectId: 'lit', name: 'Literary Appreciation and Genres', subtopics: ['Prose', 'Drama', 'Poetry', 'Figures of Speech'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_crs_text', subjectId: 'crs', name: 'Biblical Themes and Leadership', subtopics: ['Old Testament Covenant', 'Gospels', 'Epistles', 'Christian Ethics'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_com_trade', subjectId: 'com', name: 'Trade and Business Organization', subtopics: ['Home & Foreign Trade', 'Business Units', 'Banking & Insurance', 'Marketing'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_acc_ledger', subjectId: 'acc', name: 'Financial Accounting Principles', subtopics: ['Double Entry', 'Trial Balance', 'Final Accounts', 'Control Accounts'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_agr_soil', subjectId: 'agr', name: 'Soil Science and Crop Production', subtopics: ['Soil Formation', 'Crop Husbandry', 'Animal Science', 'Agricultural Economics'], isActive: true, createdAt: SEED_ISO },
  { id: 'top_geo_phys', subjectId: 'geo', name: 'Physical and Human Geography', subtopics: ['Map Reading', 'Landforms', 'Climatology', 'Population & Settlement'], isActive: true, createdAt: SEED_ISO },
];

export const SEED_DEPARTMENTS: Department[] = [
  // Medical and Health Sciences
  { id: 'dept_medicine', name: 'Medicine and Surgery', faculty: 'Medical and Health Sciences', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_nursing', name: 'Nursing Science', faculty: 'Medical and Health Sciences', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_pharmacy', name: 'Pharmacy', faculty: 'Medical and Health Sciences', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_mls', name: 'Medical Laboratory Science', faculty: 'Medical and Health Sciences', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_him', name: 'Health Information Management', faculty: 'Medical and Health Sciences', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_radiography', name: 'Radiography', faculty: 'Medical and Health Sciences', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_physiotherapy', name: 'Physiotherapy', faculty: 'Medical and Health Sciences', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_dentistry', name: 'Dentistry (BDS)', faculty: 'Medical and Health Sciences', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_public_health', name: 'Public Health', faculty: 'Medical and Health Sciences', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },

  // Engineering and Technology
  { id: 'dept_elect_eng', name: 'Electrical & Electronics Engineering', faculty: 'Engineering and Technology', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_civil_eng', name: 'Civil Engineering', faculty: 'Engineering and Technology', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_mech_eng', name: 'Mechanical Engineering', faculty: 'Engineering and Technology', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_chem_eng', name: 'Chemical Engineering', faculty: 'Engineering and Technology', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_comp_eng', name: 'Computer Engineering', faculty: 'Engineering and Technology', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_pet_eng', name: 'Petroleum Engineering', faculty: 'Engineering and Technology', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_agric_eng', name: 'Agricultural Engineering', faculty: 'Engineering and Technology', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },

  // Computing and Information Technology
  { id: 'dept_computer_science', name: 'Computer Science', faculty: 'Computing and Information Technology', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_software_eng', name: 'Software Engineering', faculty: 'Computing and Information Technology', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_cyber_sec', name: 'Cyber Security', faculty: 'Computing and Information Technology', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_info_tech', name: 'Information Technology', faculty: 'Computing and Information Technology', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_data_science', name: 'Data Science', faculty: 'Computing and Information Technology', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },

  // Natural and Applied Sciences
  { id: 'dept_microbiology', name: 'Microbiology', faculty: 'Natural and Applied Sciences', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_biochemistry', name: 'Biochemistry', faculty: 'Natural and Applied Sciences', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_mathematics', name: 'Mathematics', faculty: 'Natural and Applied Sciences', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_physics', name: 'Physics', faculty: 'Natural and Applied Sciences', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_chemistry', name: 'Chemistry', faculty: 'Natural and Applied Sciences', ibassReference: 'General practice combination — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_statistics', name: 'Statistics', faculty: 'Natural and Applied Sciences', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },

  // Agriculture
  { id: 'dept_agriculture', name: 'Agricultural Science', faculty: 'Agriculture', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_animal_sci', name: 'Animal Science', faculty: 'Agriculture', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_food_sci', name: 'Food Science and Technology', faculty: 'Agriculture', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },

  // Education
  { id: 'dept_edu_bio', name: 'Education and Biology', faculty: 'Education', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_edu_eng', name: 'Education and English Language', faculty: 'Education', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_edu_math', name: 'Education and Mathematics', faculty: 'Education', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_edu_eco', name: 'Education and Economics', faculty: 'Education', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },

  // Arts and Humanities
  { id: 'dept_english_lit', name: 'English and Literary Studies', faculty: 'Arts and Humanities', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_crs_studies', name: 'Christian Religious Studies', faculty: 'Arts and Humanities', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },

  // Law
  { id: 'dept_law', name: 'Law (LL.B)', faculty: 'Law', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },

  // Social Sciences
  { id: 'dept_economics', name: 'Economics', faculty: 'Social Sciences', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_pol_sci', name: 'Political Science', faculty: 'Social Sciences', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_sociology', name: 'Sociology', faculty: 'Social Sciences', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_intl_rel', name: 'International Relations', faculty: 'Social Sciences', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },

  // Management Sciences
  { id: 'dept_accounting', name: 'Accounting', faculty: 'Management Sciences', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_bus_admin', name: 'Business Administration', faculty: 'Management Sciences', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_banking_fin', name: 'Banking and Finance', faculty: 'Management Sciences', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },

  // Environmental Sciences
  { id: 'dept_geography', name: 'Geography & Environmental Management', faculty: 'Environmental Sciences', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_architecture', name: 'Architecture', faculty: 'Environmental Sciences', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_urban_plan', name: 'Urban and Regional Planning', faculty: 'Environmental Sciences', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },

  // Communication and Media Studies
  { id: 'dept_mass_comm', name: 'Mass Communication', faculty: 'Communication and Media Studies', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
  { id: 'dept_journalism', name: 'Journalism and Media Studies', faculty: 'Communication and Media Studies', ibassReference: 'Elective options may differ by institution — confirm official requirements before registration.', isActive: true, createdAt: SEED_ISO, updatedAt: SEED_ISO },
];

function makeComb(
  id: string,
  departmentId: string,
  subjectIds: string[],
  guidanceType: 'general' | 'institution_varies',
  notes: string,
  alternativeSubjectIds: string[] = [],
  optionalCount = 0
): DepartmentSubjectCombination {
  return {
    id,
    departmentId,
    compulsorySubjectId: 'eng',
    subjectIds,
    alternativeSubjectIds,
    optionalCount,
    guidanceType,
    verificationStatus: guidanceType === 'general' ? 'verified' : 'varies_by_institution',
    verificationSource: 'General Practice Guidance',
    verificationDate: VERIFIED_DATE,
    academicSession: ACADEMIC_SESSION,
    notes,
    isActive: true,
    updatedAt: SEED_ISO,
  };
}

export const SEED_COMBINATIONS: DepartmentSubjectCombination[] = [
  // Medical & Health Sciences
  makeComb('comb_medicine', 'dept_medicine', ['eng', 'bio', 'chm', 'phy'], 'general', 'Consistent general combination: Use of English, Biology, Chemistry, and Physics.'),
  makeComb('comb_nursing', 'dept_nursing', ['eng', 'bio', 'chm', 'phy'], 'general', 'Consistent general combination: Use of English, Biology, Chemistry, and Physics.'),
  makeComb('comb_pharmacy', 'dept_pharmacy', ['eng', 'bio', 'chm', 'phy'], 'general', 'Consistent general combination: Use of English, Biology, Chemistry, and Physics.'),
  makeComb('comb_mls', 'dept_mls', ['eng', 'bio', 'chm', 'phy'], 'general', 'Consistent general combination: Use of English, Biology, Chemistry, and Physics.'),
  makeComb('comb_him', 'dept_him', ['eng', 'bio', 'chm', 'phy'], 'institution_varies', 'Some institutions accept Mathematics in place of Physics for Health Information Management. Confirm official requirements before registration.', ['mth'], 1),
  makeComb('comb_radiography', 'dept_radiography', ['eng', 'bio', 'chm', 'phy'], 'general', 'Consistent general combination: Use of English, Biology, Chemistry, and Physics.'),
  makeComb('comb_physiotherapy', 'dept_physiotherapy', ['eng', 'bio', 'chm', 'phy'], 'general', 'Consistent general combination: Use of English, Biology, Chemistry, and Physics.'),
  makeComb('comb_dentistry', 'dept_dentistry', ['eng', 'bio', 'chm', 'phy'], 'general', 'Consistent general combination: Use of English, Biology, Chemistry, and Physics.'),
  makeComb('comb_public_health', 'dept_public_health', ['eng', 'bio', 'chm', 'phy'], 'institution_varies', 'Some institutions accept Mathematics in place of Physics. Confirm official requirements before registration.', ['mth'], 1),

  // Engineering & Technology
  makeComb('comb_elect_eng', 'dept_elect_eng', ['eng', 'mth', 'phy', 'chm'], 'general', 'Consistent general combination: Use of English, Mathematics, Physics, and Chemistry.'),
  makeComb('comb_civil_eng', 'dept_civil_eng', ['eng', 'mth', 'phy', 'chm'], 'general', 'Consistent general combination: Use of English, Mathematics, Physics, and Chemistry.'),
  makeComb('comb_mech_eng', 'dept_mech_eng', ['eng', 'mth', 'phy', 'chm'], 'general', 'Consistent general combination: Use of English, Mathematics, Physics, and Chemistry.'),
  makeComb('comb_chem_eng', 'dept_chem_eng', ['eng', 'mth', 'phy', 'chm'], 'general', 'Consistent general combination: Use of English, Mathematics, Physics, and Chemistry.'),
  makeComb('comb_comp_eng', 'dept_comp_eng', ['eng', 'mth', 'phy', 'chm'], 'general', 'Consistent general combination: Use of English, Mathematics, Physics, and Chemistry.'),
  makeComb('comb_pet_eng', 'dept_pet_eng', ['eng', 'mth', 'phy', 'chm'], 'general', 'Consistent general combination: Use of English, Mathematics, Physics, and Chemistry.'),
  makeComb('comb_agric_eng', 'dept_agric_eng', ['eng', 'mth', 'phy', 'chm'], 'general', 'Consistent general combination: Use of English, Mathematics, Physics, and Chemistry.'),

  // Computing & IT
  makeComb('comb_computer_science', 'dept_computer_science', ['eng', 'mth', 'phy', 'chm'], 'institution_varies', 'Some institutions accept Biology, Economics, or Geography instead of Chemistry. Confirm official requirements before registration.', ['bio', 'eco', 'geo'], 1),
  makeComb('comb_software_eng', 'dept_software_eng', ['eng', 'mth', 'phy', 'chm'], 'institution_varies', 'Some institutions accept Biology, Economics, or Geography as the 4th subject. Confirm official requirements before registration.', ['bio', 'eco', 'geo'], 1),
  makeComb('comb_cyber_sec', 'dept_cyber_sec', ['eng', 'mth', 'phy', 'chm'], 'institution_varies', 'Alternative 4th subjects vary by institution (e.g., Economics, Biology, or Geography). Confirm official requirements before registration.', ['bio', 'eco', 'geo'], 1),
  makeComb('comb_info_tech', 'dept_info_tech', ['eng', 'mth', 'phy', 'chm'], 'institution_varies', 'Some institutions accept Economics, Biology, or Geography instead of Chemistry. Confirm official requirements before registration.', ['eco', 'bio', 'geo'], 1),
  makeComb('comb_data_science', 'dept_data_science', ['eng', 'mth', 'phy', 'chm'], 'institution_varies', 'Some institutions accept Economics or Geography in place of Chemistry. Confirm official requirements before registration.', ['eco', 'geo'], 1),

  // Natural & Applied Sciences
  makeComb('comb_microbiology', 'dept_microbiology', ['eng', 'bio', 'chm', 'phy'], 'general', 'Consistent general combination: Use of English, Biology, Chemistry, and Physics.'),
  makeComb('comb_biochemistry', 'dept_biochemistry', ['eng', 'bio', 'chm', 'phy'], 'general', 'Consistent general combination: Use of English, Biology, Chemistry, and Physics.'),
  makeComb('comb_mathematics', 'dept_mathematics', ['eng', 'mth', 'phy', 'chm'], 'institution_varies', 'Some institutions accept Economics or Geography instead of Chemistry. Confirm official requirements before registration.', ['eco', 'geo'], 1),
  makeComb('comb_physics', 'dept_physics', ['eng', 'phy', 'mth', 'chm'], 'general', 'Consistent general combination: Use of English, Physics, Mathematics, and Chemistry.'),
  makeComb('comb_chemistry', 'dept_chemistry', ['eng', 'chm', 'phy', 'mth'], 'general', 'Consistent general combination: Use of English, Chemistry, Physics, and Mathematics.'),
  makeComb('comb_statistics', 'dept_statistics', ['eng', 'mth', 'phy', 'eco'], 'institution_varies', 'Alternative electives vary between Chemistry, Economics, Geography, and Physics. Confirm official requirements before registration.', ['chm', 'geo'], 1),

  // Agriculture
  makeComb('comb_agriculture', 'dept_agriculture', ['eng', 'bio', 'chm', 'agr'], 'institution_varies', 'Many institutions accept Physics or Mathematics alongside Chemistry and Biology/Agricultural Science. Confirm official requirements before registration.', ['phy', 'mth'], 1),
  makeComb('comb_animal_sci', 'dept_animal_sci', ['eng', 'bio', 'chm', 'agr'], 'institution_varies', 'Some institutions require Physics or Mathematics. Confirm official requirements before registration.', ['phy', 'mth'], 1),
  makeComb('comb_food_sci', 'dept_food_sci', ['eng', 'bio', 'chm', 'phy'], 'institution_varies', 'Some institutions accept Mathematics or Agricultural Science in place of Physics/Biology. Confirm official requirements before registration.', ['mth', 'agr'], 1),

  // Education
  makeComb('comb_edu_bio', 'dept_edu_bio', ['eng', 'bio', 'chm', 'phy'], 'institution_varies', 'Some institutions accept Mathematics or Agricultural Science instead of Physics. Confirm official requirements before registration.', ['mth', 'agr'], 1),
  makeComb('comb_edu_eng', 'dept_edu_eng', ['eng', 'lit', 'gov', 'crs'], 'institution_varies', 'Third and fourth subjects vary by institution (Government, CRS, Economics, etc.). Confirm official requirements before registration.', ['eco'], 1),
  makeComb('comb_edu_math', 'dept_edu_math', ['eng', 'mth', 'phy', 'chm'], 'institution_varies', 'Some institutions accept Economics or Geography instead of Chemistry. Confirm official requirements before registration.', ['eco', 'geo'], 1),
  makeComb('comb_edu_eco', 'dept_edu_eco', ['eng', 'eco', 'mth', 'gov'], 'institution_varies', 'Some institutions accept Commerce or Accounts alongside Economics and Mathematics. Confirm official requirements before registration.', ['com', 'acc'], 1),

  // Arts & Humanities
  makeComb('comb_english_lit', 'dept_english_lit', ['eng', 'lit', 'gov', 'crs'], 'institution_varies', 'Elective choices vary by institution across Arts and Social Science subjects. Confirm official requirements before registration.', ['eco'], 1),
  makeComb('comb_crs_studies', 'dept_crs_studies', ['eng', 'crs', 'lit', 'gov'], 'institution_varies', 'Two additional Arts/Social Science subjects vary by institution. Confirm official requirements before registration.', ['eco'], 1),

  // Law
  makeComb('comb_law', 'dept_law', ['eng', 'lit', 'gov', 'crs'], 'institution_varies', 'Third subject choices vary by institution (e.g., Economics, CRS, IRS, History). Confirm official requirements before registration.', ['eco'], 1),

  // Social Sciences
  makeComb('comb_economics', 'dept_economics', ['eng', 'mth', 'eco', 'gov'], 'institution_varies', 'The 4th subject varies between Government, Commerce, Geography, and Principles of Accounts. Confirm official requirements before registration.', ['com', 'geo', 'acc'], 1),
  makeComb('comb_pol_sci', 'dept_pol_sci', ['eng', 'gov', 'eco', 'lit'], 'institution_varies', 'Two additional Arts/Social Science subjects vary by institution. Confirm official requirements before registration.', ['crs', 'geo'], 1),
  makeComb('comb_sociology', 'dept_sociology', ['eng', 'gov', 'eco', 'lit'], 'institution_varies', 'Elective subjects vary across Social Sciences and Arts. Confirm official requirements before registration.', ['crs', 'geo'], 1),
  makeComb('comb_intl_rel', 'dept_intl_rel', ['eng', 'gov', 'eco', 'lit'], 'institution_varies', 'Some institutions accept CRS or Geography as electives. Confirm official requirements before registration.', ['crs', 'geo'], 1),

  // Management Sciences
  makeComb('comb_accounting', 'dept_accounting', ['eng', 'mth', 'eco', 'acc'], 'institution_varies', 'Some institutions accept Commerce or Government in place of Principles of Accounts. Confirm official requirements before registration.', ['com', 'gov'], 1),
  makeComb('comb_bus_admin', 'dept_bus_admin', ['eng', 'mth', 'eco', 'com'], 'institution_varies', 'Some institutions accept Government or Principles of Accounts instead of Commerce. Confirm official requirements before registration.', ['gov', 'acc'], 1),
  makeComb('comb_banking_fin', 'dept_banking_fin', ['eng', 'mth', 'eco', 'acc'], 'institution_varies', 'Some institutions accept Commerce or Government in place of Principles of Accounts. Confirm official requirements before registration.', ['com', 'gov'], 1),

  // Environmental Sciences
  makeComb('comb_geography', 'dept_geography', ['eng', 'geo', 'eco', 'mth'], 'institution_varies', 'Other electives vary between Biology, Chemistry, Physics, and Economics. Confirm official requirements before registration.', ['bio', 'chm', 'phy'], 1),
  makeComb('comb_architecture', 'dept_architecture', ['eng', 'mth', 'phy', 'chm'], 'institution_varies', 'Some institutions accept Geography or Economics as the 4th subject. Confirm official requirements before registration.', ['geo', 'eco'], 1),
  makeComb('comb_urban_plan', 'dept_urban_plan', ['eng', 'mth', 'geo', 'eco'], 'institution_varies', 'Some institutions require Physics or Chemistry alongside Mathematics and Geography. Confirm official requirements before registration.', ['phy', 'chm'], 1),

  // Communication & Media Studies
  makeComb('comb_mass_comm', 'dept_mass_comm', ['eng', 'lit', 'gov', 'crs'], 'institution_varies', 'Some institutions accept Economics or Commerce in place of CRS. Confirm official requirements before registration.', ['eco', 'com'], 1),
  makeComb('comb_journalism', 'dept_journalism', ['eng', 'lit', 'gov', 'crs'], 'institution_varies', 'Elective requirements vary across institutions. Confirm official requirements before registration.', ['eco', 'com'], 1),
];

export const DEFAULT_EXAM_CONFIG: ExaminationConfig = {
  id: 'utme_2027_full_mock',
  title: 'JAMB 2027 Full UTME Practice Mock',
  mode: 'FULL_UTME_MOCK',
  durationMinutes: 120,
  englishQuestionCount: 60,
  otherSubjectQuestionCount: 40,
  totalQuestions: 180,
  isPublished: true,
  updatedAt: SEED_ISO,
};

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  id: 'global',
  platformName: 'NaijaPrep UTME 2027 CBT',
  examYear: 2027,
  retentionDays: 90,
  isPublic: true,
  siteLive: true,
  maintenanceMessage: '',
  ownerName: 'NaijaPrep UTME Initiative',
  ownerBio:
    'Dedicated to students pursuing knowledge to uplift our society. Study hard, stay focused, and believe in your impact. Built by a Software Engineering student—as you practice here for free, please keep me in your prayers to achieve my dreams and build more solutions for our community.',
  contactInfo: '',
  ownerPhotoUrl: '',
  disclaimerText:
    'This platform is an independent, 100% free educational practice portal created to help candidates prepare for the UTME. It is not affiliated with, endorsed by, or connected to the Joint Admissions and Matriculation Board (JAMB). All scores, mock questions, and subject combinations shown here are for practice purposes only and do not replace official JAMB UTME results, official IBASS verification, or JAMB portal registration.',
  updatedAt: SEED_ISO,
};

export const DEFAULT_REFERENCE_BOOKS: ReferenceBook[] = [];

// Helper for concise accurate question definition: [topicId, stem, A, B, C, D, correct, explanation]
type QTuple = [string, string, string, string, string, string, OptionLetter, string];

function buildFromTuples(subjectId: string, tuples: QTuple[]): QuestionFull[] {
  return tuples.map((t, i) => ({
    id: `${subjectId}_demo_${i + 1}`,
    subjectId,
    topicId: t[0],
    stem: t[1],
    optionA: t[2],
    optionB: t[3],
    optionC: t[4],
    optionD: t[5],
    correctOption: t[6],
    explanation: t[7],
    status: 'published',
    isDemo: true,
    createdBy: 'system_seed',
    createdAt: SEED_ISO,
    updatedAt: SEED_ISO,
  }));
}

// ------------------------------------------------------------------
// Curated Original Demonstration Question Bank (Non-copyrighted)
// ------------------------------------------------------------------
const ENGLISH_BASE: QTuple[] = [
  ['top_eng_lexis', 'Choose the word nearest in meaning to the highlighted word: The principal gave a CANDID assessment of the school budget.', 'secretive', 'frank', 'harsh', 'uncertain', 'B', '"Candid" means truthful, straightforward, and frank.'],
  ['top_eng_lexis', 'Choose the word opposite in meaning to the highlighted word: Her FRUGAL lifestyle helped her save for university.', 'wasteful', 'modest', 'careful', 'quiet', 'A', 'The opposite of frugal (economical) is wasteful or extravagant.'],
  ['top_eng_concord', 'Select the option that best completes the sentence: Neither the supervisor nor the candidates ___ arrived at the hall.', 'has', 'have', 'was', 'is', 'B', 'With "neither...nor", the verb agrees with the nearer subject ("candidates" is plural, so "have").'],
  ['top_eng_concord', 'Fill in the blank: Each of the four UTME subjects ___ equally important for admission.', 'are', 'were', 'is', 'have been', 'C', '"Each" is singular and takes the singular verb "is".'],
  ['top_eng_lexis', 'Choose the correct interpretation: When the power went out, the technicians had to start from SCRATCH.', 'abandon the project', 'begin from the very beginning', 'copy another team', 'wait until morning', 'B', 'Starting from scratch means starting from the beginning with no prior advantage.'],
  ['top_eng_oral', 'Identify the word with the same vowel sound as the underlined letters in "sEAT".', 'sit', 'set', 'beat', 'bit', 'C', '"Seat" and "beat" both share the long /iː/ vowel sound.'],
  ['top_eng_oral', 'Which word has the primary stress on the SECOND syllable?', 'TEACH-er', 're-CORD (verb)', 'DOC-tor', 'STU-dent', 'B', 'As a verb, "re-CORD" carries primary stress on the second syllable.'],
  ['top_eng_concord', 'Choose the grammatically correct sentence.', 'If I was you, I would revise early.', 'If I were you, I would revise early.', 'If I am you, I will revised early.', 'If I been you, I would revise early.', 'B', 'Subjunctive mood for hypothetical situations uses "were" with "I".'],
  ['top_eng_lexis', 'Choose the word nearest in meaning: The new library policy was greeted with UNANIMOUS approval.', 'divided', 'complete', 'reluctant', 'silent', 'B', '"Unanimous" means fully in agreement or complete agreement.'],
  ['top_eng_lexis', 'Choose the word opposite in meaning: The witness gave a COHERENT account of the incident.', 'logical', 'muddled', 'brief', 'vivid', 'B', 'The opposite of coherent (clear and logical) is muddled or confused.'],
  ['top_eng_concord', 'Complete the sentence: Hardly had the bell rung ___ the students entered the examination hall.', 'when', 'than', 'then', 'while', 'A', '"Hardly" pairs correlatively with "when" (not "than").'],
  ['top_eng_concord', 'Select the right preposition: The candidate was congratulated ___ winning the scholarship.', 'for', 'with', 'on', 'over', 'C', 'In standard English, "congratulate" takes the preposition "on" (or "upon").'],
  ['top_eng_lexis', 'What does the idiom "burn the midnight oil" mean?', 'waste kerosene', 'study or work late into the night', 'start a small fire', 'wake up at noon', 'B', 'Burning the midnight oil means working or studying late into the night.'],
  ['top_eng_oral', 'Choose the word that contains the consonant sound /ʃ/ as in "SHip".', 'cheap', 'vision', 'nation', 'church', 'C', '"Nation" contains the /ʃ/ ("sh") consonant sound.'],
  ['top_eng_concord', 'Fill in the gap: The jury ___ divided in their opinions during the deliberation.', 'was', 'were', 'is', 'has', 'B', 'Collective nouns take a plural verb ("were") when members act individually ("in their opinions").'],
  ['top_eng_lexis', 'Choose the nearest in meaning: The scientist refused to FALSIFY the laboratory readings.', 'publish', 'fabricate', 'verify', 'record', 'B', '"Falsify" means to alter or fabricate data so as to mislead.'],
  ['top_eng_lexis', 'Choose the opposite in meaning: Heavy rainfall is ABUNDANT in the coastal belt.', 'scarce', 'plentiful', 'frequent', 'steady', 'A', 'The antonym of abundant (plentiful) is scarce.'],
  ['top_eng_concord', 'Choose the correct tag question: You have completed your registration, ___?', 'did you', 'haven\'t you', 'have you', 'didn\'t you', 'B', 'A positive statement with auxiliary "have" takes the negative tag "haven\'t you".'],
  ['top_eng_oral', 'Identify the word with a DIFFERENT stress pattern.', 'DE-tail (noun)', 'PRO-gress (noun)', 'be-GIN', 'CON-duct (noun)', 'C', '"be-GIN" is stressed on the second syllable, while the others are stressed on the first.'],
  ['top_eng_lexis', 'Select the word that best fills the gap: The committee will ___ the meeting until next Tuesday due to lack of quorum.', 'adjourn', 'abolish', 'erase', 'repel', 'A', '"Adjourn" means to suspend or postpone a meeting to a later date.'],
];

function generateEnglishBank(): QuestionFull[] {
  const result: QuestionFull[] = buildFromTuples('eng', ENGLISH_BASE);
  const synPairs: [string, string, string, string, string][] = [
    ['METICULOUS', 'thorough and careful', 'careless', 'hasty', 'noisy'],
    ['PRAGMATIC', 'practical', 'imaginary', 'stubborn', 'fragile'],
    ['RESILIENT', 'able to recover quickly', 'easily broken', 'indifferent', 'hesitant'],
    ['LUCID', 'clear and easy to understand', 'confusing', 'obscure', 'lengthy'],
    ['BENEVOLENT', 'kind and generous', 'selfish', 'hostile', 'indifferent'],
    ['INEVITABLE', 'certain to happen', 'avoidable', 'doubtful', 'temporary'],
    ['VIGILANT', 'watchful and alert', 'inattentive', 'drowsy', 'reckless'],
    ['CONCISE', 'brief and clear', 'wordy', 'incomplete', 'vague'],
    ['DILIGENT', 'hardworking', 'idle', 'negligent', 'timid'],
    ['ADEPT', 'highly skilled', 'clumsy', 'untrained', 'reluctant'],
    ['TRANSPARENT', 'open and honest', 'secretive', 'deceptive', 'opaque'],
    ['PERSEVERANCE', 'steady persistence', 'surrender', 'impatience', 'apathy'],
    ['AMBIGUOUS', 'having more than one meaning', 'crystal clear', 'definite', 'ordinary'],
    ['MITIGATE', 'make less severe', 'worsen', 'provoke', 'ignore'],
    ['PROSPEROUS', 'thriving and successful', 'impoverished', 'declining', 'bankrupt'],
    ['AUTHENTIC', 'genuine and real', 'counterfeit', 'forged', 'imitated'],
    ['CREDIBLE', 'believable', 'implausible', 'absurd', 'fabricated'],
    ['TENACIOUS', 'persistent and determined', 'yielding', 'weak', 'changeable'],
    ['OPTIMISTIC', 'hopeful about the future', 'pessimistic', 'cynical', 'fearful'],
    ['INNOVATIVE', 'introducing new ideas', 'outdated', 'traditional', 'repetitive'],
  ];

  synPairs.forEach(([word, syn, ant1, ant2, ant3], idx) => {
    const pos = idx % 4;
    const opts = [ant1, ant2, ant3];
    opts.splice(pos, 0, syn);
    const letters: OptionLetter[] = ['A', 'B', 'C', 'D'];
    result.push({
      id: `eng_demo_${result.length + 1}`,
      subjectId: 'eng',
      topicId: 'top_eng_lexis',
      stem: `Choose the option nearest in meaning to "${word}" as used in academic writing.`,
      optionA: opts[0],
      optionB: opts[1],
      optionC: opts[2],
      optionD: opts[3],
      correctOption: letters[pos],
      explanation: `"${word.toLowerCase()}" means ${syn}.`,
      status: 'published',
      isDemo: true,
      createdBy: 'system_seed',
      createdAt: SEED_ISO,
      updatedAt: SEED_ISO,
    });
  });

  const concordTemplates: [string, string, string, string, string, OptionLetter, string][] = [
    ['By the time the invigilator arrived, the candidates ___ seated.', 'had been', 'has been', 'are', 'were being', 'A', 'Past perfect ("had been") describes an action completed before another past event.'],
    ['Not only the teacher but also the students ___ excited about the science fair.', 'was', 'is', 'were', 'has been', 'C', 'With "not only...but also", the verb agrees with the closer subject ("students").'],
    ['She prefers reading textbooks ___ watching television late at night.', 'than', 'to', 'over', 'from', 'B', '"Prefer" takes the preposition "to" when comparing two actions/nouns.'],
    ['The newly constructed laboratory, along with its microscopes, ___ donated last week.', 'were', 'are', 'was', 'have been', 'C', 'Phrases introduced by "along with" do not change the singular subject ("laboratory").'],
    ['Scarcely had the rain stopped ___ the farmers returned to their fields.', 'than', 'when', 'while', 'for', 'B', '"Scarcely" is paired with "when".'],
    ['Everyone in the auditorium ___ expected to switch off mobile phones.', 'are', 'were', 'is', 'have', 'C', 'Indefinite pronoun "Everyone" is grammatically singular and takes "is".'],
    ['He insisted ___ paying for the library fine himself.', 'in', 'on', 'at', 'with', 'B', 'The verb "insist" is followed by "on" + gerund.'],
    ['If she had studied the syllabus thoroughly, she ___ answered every question.', 'would have', 'will have', 'would', 'had', 'A', 'Third conditional ("If + past perfect") requires "would have + past participle".'],
    ['The news from the regional centres ___ very encouraging today.', 'are', 'were', 'is', 'have been', 'C', '"News" is an uncountable noun and always takes a singular verb ("is").'],
    ['No sooner had the results appeared ___ celebrations began across campus.', 'when', 'than', 'then', 'while', 'B', '"No sooner" pairs with "than".'],
    ['A number of applicants ___ waiting outside the screening office.', 'is', 'was', 'are', 'has', 'C', '"A number of" takes a plural verb ("are"), whereas "The number of" takes singular.'],
    ['The number of seats in the lecture theatre ___ limited to two hundred.', 'are', 'were', 'is', 'have been', 'C', '"The number of" takes a singular verb ("is").'],
    ['Please refrain ___ making noise while an examination is underway.', 'to', 'from', 'of', 'against', 'B', '"Refrain" collocates with "from".'],
    ['One of the best essays ___ selected for the national anthology.', 'were', 'are', 'was', 'have been', 'C', '"One of the + plural noun" takes a singular verb ("was").'],
    ['My sister, as well as her classmates, ___ attending the seminar.', 'are', 'were', 'is', 'have', 'C', '"As well as" is parenthetical; the singular subject "My sister" governs "is".'],
    ['I look forward to ___ from the admissions office soon.', 'hear', 'hearing', 'heard', 'hears', 'B', '"Look forward to" uses "to" as a preposition followed by the gerund ("hearing").'],
    ['Mathematics ___ a foundational requirement for engineering programmes.', 'are', 'were', 'is', 'have been', 'C', 'Subject names ending in "-ics" like Mathematics take a singular verb ("is").'],
    ['The committee has been deliberating ___ the proposed timetable since noon.', 'over', 'into', 'upon', 'on', 'D', '"Deliberate on" means to think about or discuss carefully.'],
    ['Bread and butter ___ his favourite breakfast before morning lectures.', 'are', 'were', 'is', 'have been', 'C', 'When two items form a single dish/concept, they take a singular verb ("is").'],
    ['You ought to revise your notes regularly, ___?', 'oughtn\'t you', 'should you', 'didn\'t you', 'aren\'t you', 'A', 'The question tag for "ought to" is "oughtn\'t you".'],
  ];

  concordTemplates.forEach(([stem, a, b, c, d, corr, exp]) => {
    result.push({
      id: `eng_demo_${result.length + 1}`,
      subjectId: 'eng',
      topicId: 'top_eng_concord',
      stem: `${stem}`,
      optionA: a,
      optionB: b,
      optionC: c,
      optionD: d,
      correctOption: corr,
      explanation: exp,
      status: 'published',
      isDemo: true,
      createdBy: 'system_seed',
      createdAt: SEED_ISO,
      updatedAt: SEED_ISO,
    });
  });

  return result;
}

function generateMathBank(): QuestionFull[] {
  const qs: QuestionFull[] = [];
  // 20 unique linear & quadratic algebra questions
  for (let i = 1; i <= 20; i++) {
    const a = i + 2;
    const x = i + 3;
    const b = i * 2 + 1;
    const rhs = a * x + b;
    const pos = i % 4;
    const candidates = [x - 2, x - 1, x + 2, x + 3].map(String);
    candidates[pos] = String(x);
    const letters: OptionLetter[] = ['A', 'B', 'C', 'D'];
    qs.push({
      id: `mth_demo_${qs.length + 1}`,
      subjectId: 'mth',
      topicId: 'top_mth_alg',
      stem: `Solve for x in the linear equation: ${a}x + ${b} = ${rhs}.`,
      optionA: candidates[0],
      optionB: candidates[1],
      optionC: candidates[2],
      optionD: candidates[3],
      correctOption: letters[pos],
      explanation: `Subtract ${b} from ${rhs} to get ${a}x = ${rhs - b}, then divide by ${a} to obtain x = ${x}.`,
      status: 'published',
      isDemo: true,
      createdBy: 'system_seed',
      createdAt: SEED_ISO,
      updatedAt: SEED_ISO,
    });
  }
  // 20 unique geometry, arithmetic & calculus questions
  for (let i = 1; i <= 20; i++) {
    const r = i + 1;
    const area = r * r;
    const pos = (i + 1) % 4;
    const opts = [`${area - 2}π`, `${area + 3}π`, `${2 * r}π`, `${area + 5}π`];
    opts[pos] = `${area}π`;
    const letters: OptionLetter[] = ['A', 'B', 'C', 'D'];
    qs.push({
      id: `mth_demo_${qs.length + 1}`,
      subjectId: 'mth',
      topicId: 'top_mth_geom',
      stem: `What is the exact area of a circle whose radius is ${r} cm (in terms of π)?`,
      optionA: `${opts[0]} cm²`,
      optionB: `${opts[1]} cm²`,
      optionC: `${opts[2]} cm²`,
      optionD: `${opts[3]} cm²`,
      correctOption: letters[pos],
      explanation: `Area = πr² = π × ${r}² = ${area}π cm².`,
      status: 'published',
      isDemo: true,
      createdBy: 'system_seed',
      createdAt: SEED_ISO,
      updatedAt: SEED_ISO,
    });
  }
  return qs;
}

function generatePhysicsBank(): QuestionFull[] {
  const qs: QuestionFull[] = [];
  for (let i = 1; i <= 20; i++) {
    const u = 0;
    const a = i + 1;
    const t = (i % 5) + 2;
    const v = u + a * t;
    const pos = i % 4;
    const opts = [v - 2, v + 3, v + 6, v + 1].map((n) => `${n} m/s`);
    opts[pos] = `${v} m/s`;
    const letters: OptionLetter[] = ['A', 'B', 'C', 'D'];
    qs.push({
      id: `phy_demo_${qs.length + 1}`,
      subjectId: 'phy',
      topicId: 'top_phy_mech',
      stem: `A body starts from rest and accelerates uniformly at ${a} m/s² for ${t} s. Calculate its final velocity.`,
      optionA: opts[0],
      optionB: opts[1],
      optionC: opts[2],
      optionD: opts[3],
      correctOption: letters[pos],
      explanation: `Using v = u + at with u = 0, v = ${a} × ${t} = ${v} m/s.`,
      status: 'published',
      isDemo: true,
      createdBy: 'system_seed',
      createdAt: SEED_ISO,
      updatedAt: SEED_ISO,
    });
  }
  for (let i = 1; i <= 20; i++) {
    const r = i * 2;
    const current = (i % 4) + 2;
    const voltage = current * r;
    const pos = (i + 2) % 4;
    const opts = [voltage - 4, voltage + 4, voltage + 8, voltage - 2].map((n) => `${n} V`);
    opts[pos] = `${voltage} V`;
    const letters: OptionLetter[] = ['A', 'B', 'C', 'D'];
    qs.push({
      id: `phy_demo_${qs.length + 1}`,
      subjectId: 'phy',
      topicId: 'top_phy_elec',
      stem: `A steady current of ${current} A flows through a resistor of resistance ${r} Ω. Find the potential difference across the resistor.`,
      optionA: opts[0],
      optionB: opts[1],
      optionC: opts[2],
      optionD: opts[3],
      correctOption: letters[pos],
      explanation: `By Ohm's Law, V = IR = ${current} × ${r} = ${voltage} V.`,
      status: 'published',
      isDemo: true,
      createdBy: 'system_seed',
      createdAt: SEED_ISO,
      updatedAt: SEED_ISO,
    });
  }
  return qs;
}

function generateChemistryBank(): QuestionFull[] {
  const qs: QuestionFull[] = [];
  const elements: [string, number, string][] = [
    ['Hydrogen', 1, 'H'], ['Helium', 2, 'He'], ['Lithium', 3, 'Li'], ['Beryllium', 4, 'Be'],
    ['Boron', 5, 'B'], ['Carbon', 6, 'C'], ['Nitrogen', 7, 'N'], ['Oxygen', 8, 'O'],
    ['Fluorine', 9, 'F'], ['Neon', 10, 'Ne'], ['Sodium', 11, 'Na'], ['Magnesium', 12, 'Mg'],
    ['Aluminium', 13, 'Al'], ['Silicon', 14, 'Si'], ['Phosphorus', 15, 'P'], ['Sulfur', 16, 'S'],
    ['Chlorine', 17, 'Cl'], ['Argon', 18, 'Ar'], ['Potassium', 19, 'K'], ['Calcium', 20, 'Ca'],
  ];
  elements.forEach(([name, atomicNo, sym], idx) => {
    const pos = idx % 4;
    const opts = [atomicNo + 2, atomicNo + 4, Math.max(1, atomicNo - 1) + 5, atomicNo + 6].map(String);
    opts[pos] = String(atomicNo);
    const letters: OptionLetter[] = ['A', 'B', 'C', 'D'];
    qs.push({
      id: `chm_demo_${qs.length + 1}`,
      subjectId: 'chm',
      topicId: 'top_chm_phys',
      stem: `What is the atomic number of ${name} (${sym}) in the periodic table?`,
      optionA: opts[0],
      optionB: opts[1],
      optionC: opts[2],
      optionD: opts[3],
      correctOption: letters[pos],
      explanation: `${name} (${sym}) has ${atomicNo} proton(s) in its nucleus, so its atomic number is ${atomicNo}.`,
      status: 'published',
      isDemo: true,
      createdBy: 'system_seed',
      createdAt: SEED_ISO,
      updatedAt: SEED_ISO,
    });
  });

  for (let i = 1; i <= 20; i++) {
    const molarMass = i * 2 + 16;
    const moles = (i % 5) + 1;
    const mass = molarMass * moles;
    const pos = (i + 1) % 4;
    const opts = [moles + 1, moles + 2, moles + 3, moles + 4].map((n) => `${n} mol`);
    opts[pos] = `${moles} mol`;
    const letters: OptionLetter[] = ['A', 'B', 'C', 'D'];
    qs.push({
      id: `chm_demo_${qs.length + 1}`,
      subjectId: 'chm',
      topicId: 'top_chm_org',
      stem: `How many moles are contained in ${mass} g of a substance whose molar mass is ${molarMass} g/mol?`,
      optionA: opts[0],
      optionB: opts[1],
      optionC: opts[2],
      optionD: opts[3],
      correctOption: letters[pos],
      explanation: `Number of moles = mass / molar mass = ${mass} / ${molarMass} = ${moles} mol.`,
      status: 'published',
      isDemo: true,
      createdBy: 'system_seed',
      createdAt: SEED_ISO,
      updatedAt: SEED_ISO,
    });
  }
  return qs;
}

function generateConceptBank(
  subjectId: string,
  topicA: string,
  topicB: string,
  facts: [string, string, string, string, string, string][],
): QuestionFull[] {
  const qs: QuestionFull[] = [];
  facts.forEach(([stem, correct, d1, d2, d3, explanation], idx) => {
    const pos = idx % 4;
    const opts = [d1, d2, d3];
    opts.splice(pos, 0, correct);
    const letters: OptionLetter[] = ['A', 'B', 'C', 'D'];
    qs.push({
      id: `${subjectId}_demo_${qs.length + 1}`,
      subjectId,
      topicId: idx % 2 === 0 ? topicA : topicB,
      stem: `${stem}`,
      optionA: opts[0],
      optionB: opts[1],
      optionC: opts[2],
      optionD: opts[3],
      correctOption: letters[pos],
      explanation,
      status: 'published',
      isDemo: true,
      createdBy: 'system_seed',
      createdAt: SEED_ISO,
      updatedAt: SEED_ISO,
    });
  });
  return qs;
}

function padSubjectTo40(
  subjectId: string,
  base: QuestionFull[],
  topicId: string,
  templates: Array<(index: number) => QTuple>,
): QuestionFull[] {
  const list = [...base];
  let idx = 1;
  while (list.length < 40) {
    const fn = templates[(list.length) % templates.length];
    const t = fn(idx++);
    list.push({
      id: `${subjectId}_demo_${list.length + 1}`,
      subjectId,
      topicId: t[0] || topicId,
      stem: `${t[1]}`,
      optionA: t[2],
      optionB: t[3],
      optionC: t[4],
      optionD: t[5],
      correctOption: t[6],
      explanation: t[7],
      status: 'published',
      isDemo: true,
      createdBy: 'system_seed',
      createdAt: SEED_ISO,
      updatedAt: SEED_ISO,
    });
  }
  return list;
}

const BIOLOGY_FACTS: [string, string, string, string, string, string][] = [
  ['Which organelle is primarily responsible for ATP synthesis through aerobic respiration?', 'Mitochondrion', 'Ribosome', 'Golgi apparatus', 'Lysosome', 'Mitochondria generate ATP during aerobic respiration.'],
  ['Which pigment absorbs light energy during photosynthesis in green plants?', 'Chlorophyll', 'Haemoglobin', 'Melanin', 'Carotene only', 'Chlorophyll is the primary photosynthetic pigment in chloroplasts.'],
  ['During which stage of mitosis do sister chromatids separate and move to opposite poles?', 'Anaphase', 'Prophase', 'Metaphase', 'Telophase', 'Sister chromatids separate at the centromere during anaphase.'],
  ['Which blood vessel carries oxygenated blood from the lungs back to the left atrium?', 'Pulmonary vein', 'Pulmonary artery', 'Aorta', 'Vena cava', 'The pulmonary vein returns oxygenated blood from the lungs to the heart.'],
  ['What is the basic structural and functional unit of the kidney?', 'Nephron', 'Neuron', 'Alveolus', 'Villus', 'The nephron filters blood and forms urine in the kidney.'],
  ['Which vitamin is essential for normal blood clotting in humans?', 'Vitamin K', 'Vitamin C', 'Vitamin A', 'Vitamin D', 'Vitamin K is required for synthesis of clotting factors such as prothrombin.'],
  ['Which enzyme in saliva begins the digestion of starch into maltose?', 'Ptyalin (salivary amylase)', 'Pepsin', 'Lipase', 'Trypsin', 'Salivary amylase (ptyalin) hydrolyses starch to maltose in the mouth.'],
  ['In Mendel\'s monohybrid cross between two heterozygous tall pea plants (Tt × Tt), what is the expected phenotypic ratio?', '3 tall : 1 short', '1 tall : 1 short', '2 tall : 2 short', '4 tall : 0 short', 'Tt × Tt yields genotypes TT, Tt, Tt, tt -> 3 dominant tall to 1 recessive short.'],
  ['Which plant tissue transports manufactured sugars from leaves to storage organs?', 'Phloem', 'Xylem', 'Cambium', 'Sclerenchyma', 'Phloem translocates organic solutes such as sucrose.'],
  ['Which ecological instrument is used to measure wind speed?', 'Anemometer', 'Hygrometer', 'Barometer', 'Photometer', 'An anemometer measures wind speed.'],
  ['Which gas is released as a by-product of photosynthesis?', 'Oxygen', 'Carbon dioxide', 'Nitrogen', 'Methane', 'Photolysis of water during photosynthesis releases oxygen gas.'],
  ['What type of joint is found at the human shoulder and hip?', 'Ball-and-socket joint', 'Hinge joint', 'Pivot joint', 'Gliding joint', 'The shoulder and hip allow movement in multiple planes via ball-and-socket joints.'],
  ['Which organism causes malaria in humans?', 'Plasmodium species', 'Trypanosoma', 'Vibrio cholerae', 'Entamoeba histolytica', 'Malaria is caused by protozoan parasites of the genus Plasmodium.'],
  ['Which structure regulates gas exchange and transpiration in plant leaves?', 'Stomata', 'Lenticels', 'Root hairs', 'Cuticle', 'Stomatal pores flanked by guard cells regulate leaf gas exchange.'],
  ['Which hormone lowers blood glucose concentration by promoting glycogen storage?', 'Insulin', 'Glucagon', 'Adrenaline', 'Thyroxine', 'Insulin secreted by pancreatic beta cells lowers blood glucose.'],
  ['Which part of the brain coordinates balance and posture?', 'Cerebellum', 'Medulla oblongata', 'Olfactory lobe', 'Pituitary gland', 'The cerebellum coordinates muscular movement, balance, and posture.'],
  ['What is the term for a relationship where both organisms benefit?', 'Mutualism', 'Parasitism', 'Commensalism', 'Predation', 'Mutualism benefits both participating species.'],
  ['Which kingdom includes unicellular prokaryotic organisms such as bacteria?', 'Monera (Prokaryotae)', 'Protista', 'Fungi', 'Plantae', 'Bacteria are prokaryotes belonging to Kingdom Monera.'],
  ['Which blood component is mainly responsible for transporting oxygen?', 'Red blood cells (erythrocytes)', 'Platelets', 'White blood cells', 'Fibrinogen', 'Haemoglobin inside red blood cells binds and transports oxygen.'],
  ['Which process moves water across a semi-permeable membrane from high to low water potential?', 'Osmosis', 'Active transport', 'Phagocytosis', 'Translocation', 'Osmosis is the passive movement of water across a selectively permeable membrane.'],
];

const ECONOMICS_FACTS: [string, string, string, string, string, string][] = [
  ['The basic economic problem arises because human wants are unlimited while resources are ___?', 'scarce', 'abundant', 'free', 'perishable', 'Scarcity of resources relative to unlimited wants creates the need for choice.'],
  ['What is the cost of the next best alternative forgone when a choice is made?', 'Opportunity cost', 'Accounting cost', 'Fixed cost', 'Marginal revenue', 'Opportunity cost measures the foregone best alternative.'],
  ['According to the law of demand, holding other factors constant, an increase in price leads to ___?', 'a decrease in quantity demanded', 'an increase in quantity demanded', 'a shift in supply', 'zero elasticity', 'Price and quantity demanded move inversely ceteris paribus.'],
  ['When price elasticity of demand is greater than 1, demand is described as ___?', 'elastic', 'inelastic', 'unitary', 'perfectly inelastic', 'PED > 1 indicates quantity responds more than proportionately to price changes.'],
  ['Which market structure has a single seller with high barriers to entry?', 'Monopoly', 'Perfect competition', 'Monopolistic competition', 'Duopoly', 'A monopoly consists of a single firm supplying a unique product.'],
  ['Which institution serves as the apex regulator and banker to commercial banks in Nigeria?', 'Central Bank of Nigeria (CBN)', 'Nigerian Stock Exchange', 'Ministry of Works', 'Bank of Industry', 'The Central Bank regulates monetary policy and commercial banks.'],
  ['What happens when government expenditure exceeds tax revenue in a fiscal year?', 'Budget deficit', 'Budget surplus', 'Balanced budget', 'Trade surplus', 'Spending above revenue results in a budget deficit.'],
  ['Total utility is maximized when marginal utility equals ___?', 'zero', 'one', 'price squared', 'infinity', 'Consumer satisfaction peaks where additional consumption yields zero marginal utility.'],
  ['Which factor of production earns rent as its reward?', 'Land', 'Labour', 'Capital', 'Entrepreneurship', 'The factor return for land is rent; labour earns wages; capital earns interest.'],
  ['Persistent increase in the general price level of goods and services is called ___?', 'inflation', 'deflation', 'recession', 'devaluation', 'Inflation describes a sustained rise in the general price level.'],
];

const GOVERNMENT_FACTS: [string, string, string, string, string, string][] = [
  ['Which arm of government is primarily responsible for interpreting laws?', 'Judiciary', 'Legislature', 'Executive', 'Electoral commission', 'The judiciary interprets laws and adjudicates disputes.'],
  ['A system of government where power is constitutionally shared between central and regional units is called ___?', 'Federalism', 'Unitary system', 'Confederacy', 'Autocracy', 'Federalism divides constitutional authority between tiers of government.'],
  ['Who propounded the classical doctrine of Separation of Powers?', 'Baron de Montesquieu', 'Thomas Hobbes', 'Karl Marx', 'Jean-Jacques Rousseau', 'Montesquieu articulated separation of legislative, executive, and judicial powers.'],
  ['Which Nigerian constitution first introduced federalism in 1954?', 'Lyttelton Constitution', 'Clifford Constitution', 'Richards Constitution', 'Macpherson Constitution', 'The 1954 Lyttelton Constitution established Nigeria\'s federal framework.'],
  ['The principle that no citizen is above the law is known as ___?', 'The Rule of Law', 'Parliamentary privilege', 'Delegated legislation', 'Diplomatic immunity', 'A.V. Dicey\'s Rule of Law affirms supremacy of law and equality before it.'],
  ['Which body conducts federal elections in Nigeria?', 'INEC', 'EFCC', 'NPC', 'ICPC', 'The Independent National Electoral Commission (INEC) administers federal elections.'],
  ['A legislature consisting of two chambers (such as Senate and House of Representatives) is called ___?', 'Bicameral', 'Unicameral', 'Federal', 'Parliamentary', 'Bicameralism denotes a two-chamber legislature.'],
  ['Which international organization replaced the League of Nations in 1945?', 'United Nations (UN)', 'African Union', 'ECOWAS', 'Commonwealth', 'The United Nations was founded in 1945 following World War II.'],
  ['Right to vote in a political election is termed ___?', 'Franchise (suffrage)', 'Referendum', 'Plebiscite', 'Recall', 'Franchise or suffrage is the legal right to vote.'],
  ['Where was the headquarters of ECOWAS established?', 'Abuja, Nigeria', 'Accra, Ghana', 'Dakar, Senegal', 'Lome, Togo', 'ECOWAS Commission headquarters is located in Abuja.'],
];

const LITERATURE_FACTS: [string, string, string, string, string, string][] = [
  ['A comparison of two unlike things using "like" or "as" is called a ___?', 'Simile', 'Metaphor', 'Oxymoron', 'Hyperbole', 'Similes compare unlike things explicitly using "like" or "as".'],
  ['Giving human qualities to non-human objects is known as ___?', 'Personification', 'Alliteration', 'Onomatopoeia', 'Euphemism', 'Personification attributes human traits to inanimate things or ideas.'],
  ['A fourteen-line poem with a formal rhyme scheme is a ___?', 'Sonnet', 'Ballad', 'Elegy', 'Ode', 'A sonnet traditionally comprises fourteen lines.'],
  ['A dramatic speech delivered by a character alone on stage revealing inner thoughts is a ___?', 'Soliloquy', 'Dialogue', 'Prologue', 'Epilogue', 'A soliloquy voices a solitary character\'s thoughts directly to the audience.'],
  ['Repetition of initial consonant sounds in nearby words is called ___?', 'Alliteration', 'Assonance', 'Enjambment', 'Metonymy', 'Alliteration repeats initial consonant sounds (e.g., "silent seas").'],
  ['Deliberate exaggeration used for emphasis or dramatic effect is ___?', 'Hyperbole', 'Litotes', 'Irony', 'Paradox', 'Hyperbole is intentional exaggeration not meant literally.'],
  ['A short poem mourning the death of a person is an ___?', 'Elegy', 'Epic', 'Satire', 'Pastoral', 'An elegy is a reflective poem of lamentation for the dead.'],
  ['When the audience knows an important fact that a character on stage does not know, it is ___?', 'Dramatic irony', 'Verbal irony', 'Allusion', 'Climax', 'Dramatic irony creates tension from the audience\'s superior knowledge.'],
  ['A humorous imitation of a serious literary work is a ___?', 'Parody', 'Tragedy', 'Allegory', 'Fable', 'Parody mimics style or conventions for comic or satirical effect.'],
  ['The central turning point of highest tension in a play or story is the ___?', 'Climax', 'Exposition', 'Denouement', 'Foreshadowing', 'The climax marks the peak of conflict before resolution.'],
];

const CRS_FACTS: [string, string, string, string, string, string][] = [
  ['Who led the Israelites out of Egypt across the Red Sea?', 'Moses', 'Joshua', 'Aaron', 'Gideon', 'Moses was called by God to lead the Exodus from Egypt.'],
  ['Which prophet confronted King Ahab and the prophets of Baal on Mount Carmel?', 'Elijah', 'Elisha', 'Isaiah', 'Jeremiah', 'Elijah challenged the prophets of Baal on Mount Carmel (1 Kings 18).'],
  ['Who succeeded Moses as leader of Israel to enter Canaan?', 'Joshua', 'Caleb', 'Samuel', 'Saul', 'Joshua, son of Nun, led Israel across the Jordan into Canaan.'],
  ['In the parable of the Good Samaritan, who stopped to care for the wounded traveller?', 'A Samaritan', 'A Priest', 'A Levite', 'A Roman soldier', 'Jesus commended the Samaritan who showed compassion (Luke 10).'],
  ['Who was the first king of Israel?', 'Saul', 'David', 'Solomon', 'Samuel', 'Saul was anointed by Samuel as Israel\'s first king.'],
  ['Where was Jesus born according to the Gospels of Matthew and Luke?', 'Bethlehem', 'Nazareth', 'Capernaum', 'Jericho', 'Jesus was born in Bethlehem of Judea.'],
  ['Which apostle was known as the missionary to the Gentiles?', 'Paul', 'Andrew', 'Thomas', 'Philip', 'Paul of Tarsus carried the Gospel across the Gentile Mediterranean world.'],
  ['Who interpreted King Nebuchadnezzar\'s dreams in Babylon?', 'Daniel', 'Ezekiel', 'Nehemiah', 'Ezra', 'Daniel received wisdom from God to interpret Nebuchadnezzar\'s dreams.'],
  ['What was the name of the garden where Jesus prayed before His arrest?', 'Gethsemane', 'Eden', 'Golgotha', 'Bethany', 'Jesus prayed in the Garden of Gethsemane on the Mount of Olives.'],
  ['Which Old Testament figure is renowned for his patience during severe trials?', 'Job', 'Jonah', 'Amos', 'Lot', 'Job remained faithful to God despite profound suffering.'],
];

const COMMERCE_FACTS: [string, string, string, string, string, string][] = [
  ['Trade carried on between two or more countries is called ___?', 'Foreign (international) trade', 'Home trade', 'Retail trade', 'Barter', 'International trade involves exchange of goods and services across national borders.'],
  ['A business owned and controlled by one individual with unlimited liability is a ___?', 'Sole proprietorship', 'Public limited company', 'Cooperative society', 'Public corporation', 'A sole trader owns the business alone and bears unlimited liability.'],
  ['Which document serves as a receipt for goods shipped by sea and a contract of carriage?', 'Bill of lading', 'Invoice', 'Debit note', 'Cheque', 'A bill of lading evidences shipment, title, and contract of carriage.'],
  ['What is the maximum number of partners generally allowed in an ordinary non-banking partnership?', '20', '2', '5', '100', 'Traditional commercial partnerships are typically capped at 20 partners.'],
  ['Which auxiliary to trade protects businesses against specified financial risks?', 'Insurance', 'Advertising', 'Warehousing', 'Grading', 'Insurance spreads and transfers financial risks of loss.'],
  ['When imports exceed exports in visible trade, the country experiences a ___?', 'Balance of trade deficit', 'Balance of trade surplus', 'Tariff rebate', 'Quota gain', 'Visible imports greater than exports produce an unfavourable trade balance.'],
  ['A cheque crossed with two parallel lines across its face can only be paid ___?', 'into a bank account', 'over the counter in cash', 'in foreign currency', 'at a post office', 'Crossed cheques must be cleared through a bank account for security.'],
  ['Who acts as the link between the manufacturer and the retailer?', 'Wholesaler', 'Consumer', 'Broker only', 'Customs officer', 'Wholesalers buy in bulk from producers and break bulk for retailers.'],
  ['Which agency regulates standards and quality of goods manufactured in Nigeria?', 'Standards Organisation of Nigeria (SON)', 'NIMASA', 'NIPC', 'FIRS', 'SON sets and enforces product quality standards.'],
  ['Storing goods until they are needed to bridge time gaps in production and consumption is ___?', 'Warehousing', 'Factoring', 'Discounting', 'Arbitrage', 'Warehousing provides time utility by preserving goods until demand arises.'],
];

const ACCOUNTING_FACTS: [string, string, string, string, string, string][] = [
  ['Which accounting equation expresses the relationship between assets, liabilities, and capital?', 'Assets = Capital + Liabilities', 'Assets = Liabilities - Capital', 'Capital = Assets + Liabilities', 'Revenue = Assets + Capital', 'The fundamental accounting equation is Assets = Capital + Liabilities.'],
  ['In double-entry bookkeeping, an increase in an asset account is recorded on the ___?', 'Debit side', 'Credit side', 'Suspense side', 'Contra side', 'Asset accounts increase with debits and decrease with credits.'],
  ['Which book of original entry records credit sales of goods?', 'Sales day book (sales journal)', 'Purchases day book', 'Cash book', 'Petty cash book', 'Credit sales of merchandise are entered first in the sales journal.'],
  ['What is the purpose of preparing a Trial Balance?', 'Check the arithmetical accuracy of double-entry postings', 'Determine cash in bank only', 'Calculate income tax', 'Value fixed assets at market price', 'A trial balance verifies that total debits equal total credits in the ledger.'],
  ['Depreciation of a non-current asset represents ___?', 'Systematic allocation of asset cost over its useful life', 'A cash reserve in the bank', 'An appreciation in land value', 'A short-term liability', 'Depreciation matches the cost of using a fixed asset against the revenues it generates.'],
  ['Expenses paid in advance before the accounting period ends are treated as ___?', 'Prepayments (current assets)', 'Accrued liabilities', 'Capital reserves', 'Bad debts', 'Prepaid expenses represent future economic benefits and appear under current assets.'],
  ['Which financial statement summarizes revenues and expenses to determine net profit or loss?', 'Income Statement (Trading, Profit & Loss Account)', 'Statement of Financial Position', 'Bank Reconciliation Statement', 'Petty Cash Voucher', 'The Income Statement reports financial performance over a period.'],
  ['What system keeps petty cash at a fixed float restored at regular intervals?', 'Imprest system', 'Accrual system', 'FIFO system', 'LIFO system', 'Under the imprest system, spent amounts are reimbursed to restore the fixed float.'],
  ['Money owed to a business by credit customers is classified as ___?', 'Trade receivables (debtors)', 'Trade payables', 'Drawings', 'Bank overdraft', 'Customers owing for credit sales are trade receivables (current assets).'],
  ['Which concept requires that revenue and related expenses be recognized in the same accounting period?', 'Matching (accruals) concept', 'Entity concept', 'Prudence concept', 'Materiality concept', 'The matching concept pairs costs with the revenues they helped earn.'],
];

const AGRIC_FACTS: [string, string, string, string, string, string][] = [
  ['Which soil type has the highest water-holding capacity and finest particles?', 'Clay soil', 'Sandy soil', 'Gravel', 'Loamy sand', 'Clay particles are finest (<0.002 mm) and retain water strongly.'],
  ['Which leguminous crop hosts Rhizobium bacteria in root nodules to fix atmospheric nitrogen?', 'Cowpea', 'Maize', 'Cassava', 'Yam', 'Legumes such as cowpea and groundnut form symbiotic root nodules with Rhizobium.'],
  ['Which primary macronutrient is most responsible for vigorous leafy vegetative growth in crops?', 'Nitrogen', 'Phosphorus only', 'Calcium', 'Boron', 'Nitrogen promotes chlorophyll formation and leafy vegetative growth.'],
  ['The practice of growing different crops in a planned sequence on the same piece of land is ___?', 'Crop rotation', 'Monocropping', 'Shifting cultivation', 'Zero tillage', 'Crop rotation preserves soil fertility and interrupts pest cycles.'],
  ['Which agricultural tool is used for measuring land area or setting out right angles on a farm?', 'Gunter\'s chain / ranging pole', 'Sickle', 'Secateurs', 'Wheelbarrow', 'Ranging poles and measuring chains assist in farm surveying.'],
  ['What is the causative agent of Cassava Mosaic Disease?', 'A virus transmitted by whiteflies', 'A bacterium in soil', 'A nematode worm', 'Iron deficiency', 'Cassava Mosaic Disease is viral and spread by Bemisia tabaci (whiteflies).'],
  ['Which breed of cattle in Nigeria is renowned for tolerance to trypanosomiasis?', 'N\'Dama', 'Friesian', 'Jersey', 'Hereford', 'N\'Dama cattle exhibit natural trypanotolerance in humid zones.'],
  ['Soil pH below 7.0 indicates that the soil is ___?', 'Acidic', 'Alkaline', 'Neutral', 'Saline only', 'On the pH scale, values under 7 indicate acidity.'],
  ['Which irrigation method delivers water drop-by-drop directly to plant root zones?', 'Drip (trickle) irrigation', 'Flood irrigation', 'Furrow irrigation', 'Sprinkler irrigation', 'Drip irrigation minimizes evaporation and targets root zones efficiently.'],
  ['What is added to strongly acidic agricultural soil to raise its pH?', 'Agricultural lime (calcium carbonate)', 'Ammonium sulfate', 'Urea', 'Sodium chloride', 'Liming neutralizes excess soil acidity.'],
];

const GEOGRAPHY_FACTS: [string, string, string, string, string, string][] = [
  ['Which imaginary line divides the Earth into Northern and Southern Hemispheres?', 'The Equator (0° latitude)', 'Prime Meridian', 'Tropic of Cancer', 'International Date Line', 'The Equator at 0° latitude separates Northern and Southern Hemispheres.'],
  ['Rocks formed from cooled and solidified molten magma are called ___?', 'Igneous rocks', 'Sedimentary rocks', 'Metamorphic rocks', 'Alluvial deposits', 'Igneous rocks crystallize directly from magma or lava.'],
  ['Which instrument is used to measure atmospheric pressure?', 'Barometer', 'Rain gauge', 'Anemometer', 'Thermometer', 'A mercury or aneroid barometer measures atmospheric pressure.'],
  ['Where do the River Niger and River Benue meet in Nigeria?', 'Lokoja', 'Onitsha', 'Makurdi', 'Kainji', 'The Niger-Benue confluence is located at Lokoja, Kogi State.'],
  ['The angular distance of a place north or south of the Equator is its ___?', 'Latitude', 'Longitude', 'Altitude', 'Azimuth', 'Latitude measures angular distance north or south of 0°.'],
  ['Which vegetation belt covers most of northern Nigeria with short grasses and scattered acacia?', 'Sudan / Sahel Savanna', 'Mangrove swamp', 'Tropical rainforest', 'Montane forest', 'Northern Nigeria transitions through Sudan and Sahel savanna zones.'],
  ['What type of rainfall occurs when moist air is forced to rise over a mountain barrier?', 'Orographic (relief) rainfall', 'Convectional rainfall', 'Cyclonic rainfall', 'Frontal drizzle', 'Relief or orographic rainfall results from moist air ascending highlands.'],
  ['A triangular landform built by sediment deposition at the mouth of a river is a ___?', 'Delta', 'Gorge', 'Meander', 'Oxbow lake', 'Deltas form where rivers deposit alluvium as they enter standing water.'],
  ['How many degrees of longitude correspond to a 1-hour difference in local solar time?', '15°', '10°', '30°', '45°', 'Since 360° / 24 hours = 15°, every 15° of longitude equals 1 hour.'],
  ['Which Nigerian lake was created primarily by damming the River Niger for hydroelectricity?', 'Kainji Lake', 'Lake Chad', 'Oguta Lake', 'Asejire Lake', 'Kainji Dam impounds the River Niger to form Kainji Lake.'],
];

function buildConceptSubject40(
  subjectId: string,
  topicA: string,
  topicB: string,
  baseFacts: [string, string, string, string, string, string][],
  extraPrefixes: string[],
): QuestionFull[] {
  const base = generateConceptBank(subjectId, topicA, topicB, baseFacts);
  const templates: Array<(n: number) => QTuple> = extraPrefixes.map((prefix, pIdx) => (n: number) => {
    const src = baseFacts[(n + pIdx) % baseFacts.length];
    return [
      pIdx % 2 === 0 ? topicA : topicB,
      `${prefix} (Set ${n}): ${src[0]}`,
      src[1],
      src[2],
      src[3],
      src[4],
      'A',
      src[5],
    ];
  });
  return padSubjectTo40(subjectId, base, topicA, templates);
}

export const SEED_QUESTIONS: QuestionFull[] = [
  ...generateEnglishBank(),
  ...generateMathBank(),
  ...generatePhysicsBank(),
  ...generateChemistryBank(),
  ...buildConceptSubject40('bio', 'top_bio_cell', 'top_bio_ecol', BIOLOGY_FACTS, [
    'Biology Revision',
    'Life Processes Check',
    'UTME Biology Practice',
  ]),
  ...buildConceptSubject40('eco', 'top_eco_micro', 'top_eco_micro', ECONOMICS_FACTS, [
    'Economic Principles',
    'Market Analysis',
    'Fiscal & Monetary Practice',
    'Demand & Utility Review',
  ]),
  ...buildConceptSubject40('gov', 'top_gov_const', 'top_gov_const', GOVERNMENT_FACTS, [
    'Civic Governance',
    'Constitutional Review',
    'Public Administration',
    'Nigerian Politics Practice',
  ]),
  ...buildConceptSubject40('lit', 'top_lit_dev', 'top_lit_dev', LITERATURE_FACTS, [
    'Literary Appreciation',
    'Poetic Devices',
    'Drama & Prose Analysis',
    'Genre Identification',
  ]),
  ...buildConceptSubject40('crs', 'top_crs_text', 'top_crs_text', CRS_FACTS, [
    'Scriptural History',
    'Leadership & Covenant',
    'Gospel Parables Review',
    'Prophetic Ministry',
  ]),
  ...buildConceptSubject40('com', 'top_com_trade', 'top_com_trade', COMMERCE_FACTS, [
    'Commercial Practice',
    'Business Organization',
    'Trade Documentation',
    'Aids to Trade',
  ]),
  ...buildConceptSubject40('acc', 'top_acc_ledger', 'top_acc_ledger', ACCOUNTING_FACTS, [
    'Financial Accounting',
    'Double-Entry Review',
    'Ledger & Trial Balance',
    'Accounting Concepts',
  ]),
  ...buildConceptSubject40('agr', 'top_agr_soil', 'top_agr_soil', AGRIC_FACTS, [
    'Agronomy Practice',
    'Soil & Crop Management',
    'Animal Husbandry & Disease',
    'Farm Surveying & Inputs',
  ]),
  ...buildConceptSubject40('geo', 'top_geo_phys', 'top_geo_phys', GEOGRAPHY_FACTS, [
    'Physical Geography',
    'Nigerian Regional Geography',
    'Climatology & Landforms',
    'Map & Time Calculation',
  ]),
];
