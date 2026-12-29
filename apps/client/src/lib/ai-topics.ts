// Topik masalah terbanyak (G4 fitur 25): rekap harian, staf sesuai organisasi tim.
import { apiFetch } from "@/lib/api";

export type TopicRow = {
  id: number;
  label: string;
  product: { id: number; name: string } | null;
  approx_count: number;
  user_article_id: number | null;
  can_create_article: boolean;
};

export type TopicsPayload = { recap_date: string | null; topics: TopicRow[] };

export const listAiTopics = (limit?: number) =>
  apiFetch<TopicsPayload>(`/ai-topics${limit ? `?limit=${limit}` : ""}`);

export const createTopicArticle = (topicId: number) =>
  apiFetch<{ user_article_id: number; edit_url: string }>(`/ai-topics/${topicId}/article`, { method: "POST" });

export const articleUrl = (id: number) => `/portal/manage/user-articles/${id}`;

export const approx = (n: number) => `sekitar ${n}`;
