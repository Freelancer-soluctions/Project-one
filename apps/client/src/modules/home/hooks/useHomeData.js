import { useUserSettings } from '@/hooks/useUserSettings';
import { useGetStockAlertsQuery } from '@/api/stockAPI';

/**
 * Datos del layout Home: ajustes de usuario y alertas de stock para la
 * barra lateral.
 *
 * @returns {{ settings: Object, dataCountStock: Object }} Datos listos para el render.
 */
export function useHomeData() {
  const { settings } = useUserSettings();
  const { data: dataCountStock = { data: [] } } = useGetStockAlertsQuery();

  return { settings, dataCountStock };
}
