// Cliente Supabase da Ficha RPG.
// A chave publishable foi feita para uso no navegador; nunca coloque uma chave sb_secret_ aqui.
const SUPABASE_URL = "https://covcrgrvmajeyvfnmmuc.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_cM-GNRqXlOatzVn3_hZPkA_hihOLHlr";

let clientPromise = null;

/**
 * Cria o cliente sob demanda para que uma falha no CDN não impeça
 * a ficha local de abrir. A sincronização só deve ser ativada depois
 * de configurar autenticação, tabelas e políticas RLS no Supabase.
 */
export function getSupabaseClient() {
  if (!clientPromise) {
    clientPromise = import("https://esm.sh/@supabase/supabase-js@2")
      .then(({ createClient }) => {
        if (typeof createClient !== "function") {
          throw new Error("A biblioteca do Supabase não disponibilizou createClient.");
        }

        return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          auth: {
            autoRefreshToken: true,
            persistSession: true,
            detectSessionInUrl: true
          }
        });
      })
      .catch((error) => {
        clientPromise = null;
        throw error;
      });
  }

  return clientPromise;
}

export const supabaseConfig = Object.freeze({
  url: SUPABASE_URL,
  hasPublishableKey: SUPABASE_PUBLISHABLE_KEY.startsWith("sb_publishable_")
});
