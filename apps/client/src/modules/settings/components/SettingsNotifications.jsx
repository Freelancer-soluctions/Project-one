import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { LuBell } from 'react-icons/lu';
import { PatchSettingsById } from '../api/settingsAPI';
import { getSettingsByUserIdFetch } from '../slice/settingsSlice';
import { useToast } from '@/components/ui/use-toast';

/**
 * Per-user notification preferences: remindersEnabled toggle
 * (opt-out; default true). Persists via PATCH /settings/:id.
 */
export const SettingsNotifications = () => {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const { toast } = useToast();
  const userId = useSelector((state) => state.auth.user?.data?.user?.id);
  const settings = useSelector(
    (state) => state.settings.dataSettings?.userSettings?.data
  );
  const [isSaving, setIsSaving] = useState(false);

  const remindersEnabled = settings?.remindersEnabled !== false;

  const handleRemindersChange = async (checked) => {
    if (!settings?.id) return;
    setIsSaving(true);
    try {
      await PatchSettingsById({
        id: settings.id,
        data: { remindersEnabled: Boolean(checked) },
      });
      if (userId) dispatch(getSettingsByUserIdFetch(userId));
      toast({ title: t('reminders_saved') });
    } catch {
      toast({
        title: t('error'),
        description: t('reminders_save_error'),
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <LuBell className="w-5 h-5" />
          {t('event_reminders_toggle')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          <Checkbox
            id="settings-reminders-enabled"
            checked={remindersEnabled}
            disabled={isSaving || !settings?.id}
            onCheckedChange={handleRemindersChange}
          />
          <Label
            htmlFor="settings-reminders-enabled"
            className="cursor-pointer"
          >
            {t('event_reminders_toggle')}
          </Label>
        </div>
        <p className="text-sm text-muted-foreground">
          {t('event_reminders_hint')}
        </p>
      </CardContent>
    </Card>
  );
};
