export type Child = { id: string; household_id: string; nickname: string; birth_date: string | null; due_date: string | null; archived_at: string | null };
export type Measurement = { id: string; child_id: string; measured_on: string; height_cm: number | null; weight_kg: number | null; head_cm: number | null };
export type Photo = { id: string; item_id: string; path: string; cutout: string | null; position: number };
export type ItemFields = {
  child_id: string | null; name: string; description: string | null; nz_size: string | null; label_size: string | null; type: string;
  layer: string | null; warmth: string | null; tog: number | null; room_min: number | null; room_max: number | null; seasons: string[]; colours: string[]; pattern: string | null; fabric: string | null;
  occasions: string[]; fit: string | null; condition: string | null; source: string | null; giver: string | null; cost: number | null;
  storage_location: string | null; brand: string | null; quantity: number; set_id: string | null; favourite: boolean; keepsake: boolean; has_cords: boolean; is_bulky: boolean;
};
export type Item = ItemFields & { id: string; household_id: string; status: string; status_date: string; status_note: string | null; archived_at: string | null; created_at: string; photo?: string; cut?: string };
export type ItemEvent = { id: number; kind: string; from_status: string | null; to_status: string | null; event_date: string; note: string | null };
export type Outfit = { id: string; child_id: string; name: string | null; place: 'indoors' | 'outdoors' | 'daycare' | 'car' | 'sleep'; saved: boolean; archived_at: string | null };
export type OutfitItem = { outfit_id: string; item_id: string; position: number };
export type Wear = { id: string; outfit_id: string; worn_on: string; undone_at: string | null };
export type Wish = { id: string; child_id: string | null; name: string; type: string | null; nz_size: string | null; note: string | null; got_at: string | null; archived_at: string | null };
export type GiftCard = { id: string; shop: string; amount: number; balance: number; giver: string | null; expires_on: string | null; kept_in: string | null; note: string | null; archived_at: string | null };
export type SetRow = { id: string; name: string; photos: string[] };
