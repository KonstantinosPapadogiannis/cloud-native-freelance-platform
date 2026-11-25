/** Shapes returned by /api/public/*. Mirrors the backend DTO records. */

export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
  totalPages: number;
}

export interface FreelancerCard {
  username: string;
  displayName: string;
  title: string | null;
  city: string | null;
  hourlyRate: number | null;
  avatarUrl: string | null;
  skills: string[];
  categories: string[];
  averageRating: number | null;
  reviewCount: number;
  coverImageUrl: string | null;
}

export interface PortfolioItem {
  id: number;
  title: string;
  description: string | null;
  imageUrl: string | null;
  tags: string[];
  createdAt: string;
  freelancerUsername: string;
  freelancerName: string;
  freelancerTitle: string | null;
  freelancerAvatarUrl: string | null;
}

export interface PublicReview {
  id: number;
  authorName: string;
  rating: number;
  comment: string | null;
  createdAt: string;
}

export interface FeaturedReview {
  id: number;
  rating: number;
  comment: string;
  createdAt: string;
  authorName: string;
  authorAvatarUrl: string | null;
  freelancerUsername: string;
  freelancerName: string;
  freelancerTitle: string | null;
  freelancerAvatarUrl: string | null;
}

export interface FreelancerDetail extends Omit<FreelancerCard, 'coverImageUrl'> {
  bio: string | null;
  portfolio: PortfolioItem[];
  reviews: PublicReview[];
}

export interface Category {
  id: number;
  slug: string;
  name: string;
  freelancerCount: number;
}

export interface PublicStats {
  freelancers: number;
  completedProjects: number;
  reviews: number;
  averageRating: number | null;
}

export interface PublicProject {
  id: number;
  title: string;
  description: string | null;
  budget: number | null;
  deadline: string | null;
  createdAt: string | null;
  imageUrl?: string | null;
}

export interface FreelancerQuery {
  q?: string;
  category?: string;
  city?: string;
  page?: number;
  size?: number;
}
