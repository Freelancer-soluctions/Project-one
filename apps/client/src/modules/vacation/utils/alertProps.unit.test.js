import { describe, expect, it, vi } from 'vitest';

import {
  buildDeleteErrorAlertProps,
  buildDeletedAlertProps,
  buildErrorAlertProps,
  buildSuccessAlertProps,
} from './alertProps';

const t = (key) => `t:${key}`;

describe('vacation alertProps', () => {
  it('buildSuccessAlertProps usa "update" cuando isEdit y cierra el diálogo al confirmar', () => {
    const setOpenDialog = vi.fn();
    const props = buildSuccessAlertProps({ t, isEdit: true, setOpenDialog });

    expect(props.alertTitle).toBe('t:update_record');
    expect(props.alertMessage).toBe('t:updated_successfully');
    expect(props.success).toBe(true);
    expect(props.cancel).toBe(false);
    expect(props.variantSuccess).toBe('info');

    props.onSuccess();
    expect(setOpenDialog).toHaveBeenCalledWith(false);
  });

  it('buildSuccessAlertProps usa "add" cuando no es edición', () => {
    const props = buildSuccessAlertProps({
      t,
      isEdit: false,
      setOpenDialog: vi.fn(),
    });

    expect(props.alertTitle).toBe('t:add_record');
    expect(props.alertMessage).toBe('t:added_successfully');
  });

  it('buildErrorAlertProps devuelve un alerta destructiva de operación fallida', () => {
    expect(buildErrorAlertProps({ t })).toEqual({
      alertTitle: 't:error',
      alertMessage: 't:operation_failed',
      cancel: false,
      success: false,
      destructive: true,
      variantDestructive: 'destructive',
    });
  });

  it('buildDeletedAlertProps confirma el borrado y cierra el diálogo', () => {
    const setOpenDialog = vi.fn();
    const props = buildDeletedAlertProps({ t, setOpenDialog });

    expect(props.alertTitle).toBe('');
    expect(props.alertMessage).toBe('t:deleted_successfully');
    expect(props.success).toBe(true);

    props.onSuccess();
    expect(setOpenDialog).toHaveBeenCalledWith(false);
  });

  it('buildDeleteErrorAlertProps devuelve un alerta destructiva de borrado fallido', () => {
    expect(buildDeleteErrorAlertProps({ t })).toEqual({
      alertTitle: 't:error',
      alertMessage: 't:delete_failed',
      cancel: false,
      success: false,
      destructive: true,
      variantDestructive: 'destructive',
    });
  });
});
