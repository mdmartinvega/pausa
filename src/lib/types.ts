export interface JournalEntry {
  id: string;
  entryDate: string;
  gestureId: string | null;
  category: string;
  gestureText: string;
  feeling: string;
  note: string;
  context: string;
  createdAt: string;
  updatedAt: string;
}

export interface BreathingPause {
  id: string;
  timeHhmm: string;
  label: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AppData {
  journal: JournalEntry[];
  pauses: BreathingPause[];
}
