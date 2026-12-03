import { CoverArtType } from '../components/PixelArtwork';

export type ViewMode = 'standard' | 'terminal';
export type ContentPage = 'home' | 'gallery' | 'friends' | 'about';
export type ThemeMode = 'dark' | 'light';
export type ThemePreference = 'auto' | ThemeMode;

export type PostCategory = string;

export interface PostSection {
  heading: string;
  paragraphs: string[];
  codeBlock?: {
    language: string;
    filename: string;
    code: string;
  };
  pixelTip?: string;
}

export interface BlogPostLocalized {
  title: string;
  subtitle?: string;
  category?: string;
  tags?: string[];
  readTime?: string;
  excerpt?: string;
  markdown: string;
}

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: string;
  tags: string[];
  date: string;
  readTime: string;
  views: number;
  likes: number;
  featured?: boolean;
  isPublic?: boolean;
  coverType: CoverArtType;
  coverSeed: number;
  accent: 'cyan' | 'magenta' | 'emerald' | 'amber' | 'violet';
  excerpt: string;
  markdown: string;
  assetBaseUrl?: string;
  sections?: PostSection[];
  /** Optional English translation loaded from blog/{id}/post.en.md */
  en?: BlogPostLocalized;
}

export interface AuthorProfile {
  name: string;
  handle: string;
  role: string;
  level: number;
  hp: string;
  mp: string;
  location: string;
  bio: string;
  skills: { name: string; level: number; color: string }[];
  socials: { label: string; cmd: string; url: string }[];
}
