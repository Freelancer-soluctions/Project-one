import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { format } from 'date-fns';
import PropTypes from 'prop-types';
import { CalendarIcon } from '@radix-ui/react-icons';
import { LuUsersRound } from 'react-icons/lu';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  useGetDepartmentOptionsQuery,
  useGetPositionOptionsQuery,
  useUnlinkEmployeeUserMutation,
  useCreateEmployeeUserAccountMutation,
  useLinkEmployeeUserMutation,
  useGetEmployeeAccountOptionsQuery,
} from '@/api/employeesApi';
import { cn } from '@/lib/utils';
import { pickDirty } from '@/utils/pickDirty';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { FIELD_LIMITS } from '@/config/fieldLimits';

import { selectableCatalogItems } from '../utils/catalog-options';
import { EmployeeSchema, EmployeeAccountSchema } from '../utils/schema';

/** Normalizes a raw row to form values (audit fields included). */
const mapRowToFormValues = (row) => ({
  name: row.name,
  lastName: row.lastName,
  dni: row.dni,
  email: row.email,
  phone: row.phone || '',
  address: row.address || '',
  startDate: row.startDate ? new Date(row.startDate) : new Date(),
  positionId: row.positionId ?? null,
  departmentId: row.departmentId ?? null,
  salary: row.salary.toString(),
  salaryType: row.salaryType ?? 'MONTHLY',
  createdOn: row.createdOn,
  updatedOn: row.updatedOn,
  userEmployeeCreatedName: row.userEmployeeCreatedName || '',
  userEmployeeUpdatedName: row.userEmployeeUpdatedName || '',
});

/** Empty form values; `startDate` is evaluated at reset time. */
const getEmptyFormValues = () => ({
  name: '',
  lastName: '',
  dni: '',
  email: '',
  phone: '',
  address: '',
  startDate: new Date(),
  positionId: null,
  departmentId: null,
  salary: '',
  salaryType: 'MONTHLY',
  createdOn: '',
  updatedOn: '',
  userEmployeeCreatedName: '',
  userEmployeeUpdatedName: '',
});

/** Text input field (parametrized name/label/placeholder/type). */
function EmployeeTextField({
  control,
  name,
  labelKey,
  placeholderKey,
  type = 'text',
  required = false,
}) {
  const { t } = useTranslation();
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel htmlFor={name}>
            {t(labelKey)}
            {required ? '*' : ''}
          </FormLabel>
          <FormControl>
            <Input
              id={name}
              name={name}
              placeholder={t(placeholderKey)}
              type={type}
              autoComplete="off"
              maxLength={FIELD_LIMITS.employees[name]}
              {...field}
              value={field.value ?? ''}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

EmployeeTextField.propTypes = {
  control: PropTypes.object.isRequired,
  name: PropTypes.string.isRequired,
  labelKey: PropTypes.string.isRequired,
  placeholderKey: PropTypes.string.isRequired,
  type: PropTypes.string,
  required: PropTypes.bool,
};

/** Salary numeric input (decimals allowed, no max length). */
function EmployeeSalaryTypeField({ control }) {
  const { t } = useTranslation();
  return (
    <FormField
      control={control}
      name="salaryType"
      render={({ field }) => (
        <FormItem>
          <FormLabel htmlFor="salaryType">{t('salary_type')}</FormLabel>
          <FormControl>
            <Select
              onValueChange={field.onChange}
              value={field.value ?? 'MONTHLY'}
            >
              <SelectTrigger>
                <SelectValue placeholder={t('select_salary_type')} />
              </SelectTrigger>
              <SelectContent>
                {['MONTHLY', 'HOURLY', 'PER_PROJECT'].map((st) => (
                  <SelectItem key={st} value={st}>
                    {t(st.toLowerCase())}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

EmployeeSalaryTypeField.propTypes = {
  control: PropTypes.object.isRequired,
};

function EmployeeSalaryField({ control }) {
  const { t } = useTranslation();
  return (
    <FormField
      control={control}
      name="salary"
      render={({ field }) => (
        <FormItem>
          <FormLabel htmlFor="salary">{t('salary')}*</FormLabel>
          <FormControl>
            <Input
              id="salary"
              name="salary"
              placeholder={t('employee_salary_placeholder')}
              type="number"
              autoComplete="off"
              min="0"
              step="0.01"
              {...field}
              value={field.value ?? ''}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

EmployeeSalaryField.propTypes = {
  control: PropTypes.object.isRequired,
};

/**
 * Human-readable message for a failed account action: 403 is called out
 * explicitly (RN-EU-008/011), any other status falls back to the server message.
 */
const resolveAccountActionError = (t, err) => {
  if (err?.status === 403) return t('account_forbidden');
  if (typeof err?.data === 'string') return err.data;
  return err?.data?.message || t('account_action_failed');
};

/** Inline feedback for account actions (success/error). */
function AccountFeedback({ feedback }) {
  if (!feedback) return null;
  return (
    <p
      role={feedback.type === 'error' ? 'alert' : 'status'}
      className={cn(
        'text-sm',
        feedback.type === 'error' ? 'text-destructive' : 'text-emerald-600'
      )}
    >
      {feedback.text}
    </p>
  );
}

AccountFeedback.propTypes = {
  feedback: PropTypes.shape({
    type: PropTypes.oneOf(['success', 'error']).isRequired,
    text: PropTypes.string.isRequired,
  }),
};

/** Create-account fields: password + role (validated by EmployeeAccountSchema). */
function EmployeeAccountForm({ form, roles = [] }) {
  const { t } = useTranslation();

  return (
    <div className="grid grid-cols-2 gap-4 pt-3">
      <FormField
        control={form.control}
        name="password"
        render={({ field }) => (
          <FormItem>
            <FormLabel htmlFor="account-password">{t('password')}*</FormLabel>
            <FormControl>
              <Input
                id="account-password"
                name="password"
                type="password"
                autoComplete="new-password"
                maxLength={FIELD_LIMITS.users.password}
                {...field}
                value={field.value ?? ''}
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name="roleId"
        render={({ field }) => (
          <FormItem>
            <FormLabel htmlFor="account-roleId">{t('role')}*</FormLabel>
            <Select
              onValueChange={(value) => field.onChange(Number(value))}
              value={field.value != null ? String(field.value) : ''}
            >
              <FormControl>
                <SelectTrigger id="account-roleId" className="w-full">
                  <SelectValue placeholder={t('select_role')} />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                {roles.map((role) => (
                  <SelectItem key={role.id} value={String(role.id)}>
                    {role.description}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );
}

EmployeeAccountForm.propTypes = {
  form: PropTypes.object.isRequired,
  roles: PropTypes.array,
};

/** Pick an existing user account to link (users loaded on demand). */
function EmployeeLinkUserForm({
  t,
  users,
  loading,
  value,
  onChange,
  onLink,
  busy,
}) {
  return (
    <div className="flex flex-wrap items-end gap-3 pt-3">
      <div className="flex flex-col flex-1 min-w-[220px]">
        <label htmlFor="account-link-user" className="text-sm font-medium">
          {t('link_user')}
        </label>
        <Select value={value} onValueChange={onChange} disabled={loading}>
          <SelectTrigger id="account-link-user" className="w-full mt-1">
            <SelectValue placeholder={t('select_user')} />
          </SelectTrigger>
          <SelectContent>
            {users.map((user) => (
              <SelectItem key={user.id} value={String(user.id)}>
                {`${user.name} (${user.email})`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button
        type="button"
        variant="info"
        onClick={onLink}
        disabled={!value || busy}
      >
        {t('link_user')}
      </Button>
    </div>
  );
}

EmployeeLinkUserForm.propTypes = {
  t: PropTypes.func.isRequired,
  users: PropTypes.array.isRequired,
  loading: PropTypes.bool.isRequired,
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  onLink: PropTypes.func.isRequired,
  busy: PropTypes.bool.isRequired,
};

/** Runs an account action and turns the outcome into panel feedback. */
const runAccountAction = async ({ action, successText, t, setFeedback }) => {
  setFeedback(null);
  try {
    await action();
    setFeedback({ type: 'success', text: successText });
  } catch (err) {
    setFeedback({ type: 'error', text: resolveAccountActionError(t, err) });
  }
};

/**
 * Account state + actions of one employee: link an existing user, create an
 * account, or unlink. Kept out of the panel to keep both small.
 */
function useEmployeeAccountActions({ employeeId, selectedRow, t }) {
  const [showCreate, setShowCreate] = useState(false);
  const [showLink, setShowLink] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [feedback, setFeedback] = useState(null);
  // Estado local del vínculo: la fila seleccionada es una foto del listado y
  // no se refresca al vincular/desvincular desde este panel.
  const [account, setAccount] = useState({
    userId: selectedRow?.userId ?? null,
    name: selectedRow?.linkedUserName ?? null,
  });
  const accountForm = useForm({
    resolver: zodResolver(EmployeeAccountSchema),
    defaultValues: { password: '', roleId: null },
  });
  const [unlinkEmployeeUser, { isLoading: isUnlinking }] =
    useUnlinkEmployeeUserMutation();
  const [linkEmployeeUser, { isLoading: isLinking }] =
    useLinkEmployeeUserMutation();
  const [createEmployeeUserAccount, { isLoading: isCreating }] =
    useCreateEmployeeUserAccountMutation();
  const { data: accountOptionsData, isFetching: usersLoading } =
    useGetEmployeeAccountOptionsQuery();
  const users = accountOptionsData?.data?.users ?? [];
  const roles = accountOptionsData?.data?.roles ?? [];
  const busy = isUnlinking || isCreating || isLinking;

  const run = (action, successText) =>
    runAccountAction({ action, successText, t, setFeedback });

  const handleUnlink = () =>
    run(async () => {
      await unlinkEmployeeUser(employeeId).unwrap();
      setAccount({ userId: null, name: null });
    }, t('account_unlinked'));

  const handleLink = () => {
    const userId = Number(selectedUserId);
    return run(async () => {
      await linkEmployeeUser({ id: employeeId, userId }).unwrap();
      const user = users.find((item) => item.id === userId);
      setAccount({ userId, name: user?.name ?? null });
      setSelectedUserId('');
      setShowLink(false);
    }, t('account_linked'));
  };

  const handleCreate = (values) =>
    run(async () => {
      const user = await createEmployeeUserAccount({
        id: employeeId,
        data: values,
      }).unwrap();
      accountForm.reset();
      setShowCreate(false);
      setAccount({ userId: user.id, name: user.name });
    }, t('account_created'));

  const toggleLink = () => {
    setShowLink((value) => !value);
  };

  return {
    account,
    feedback,
    accountForm,
    showCreate,
    setShowCreate,
    showLink,
    toggleLink,
    selectedUserId,
    setSelectedUserId,
    users,
    roles,
    usersLoading,
    busy,
    handleUnlink,
    handleLink,
    handleCreate,
  };
}

/**
 * Login-status panel of an existing employee: shows whether it has an account
 * and lets an authorized user link an existing user, create one, or unlink.
 */
function EmployeeAccountPanel({ employeeId, selectedRow }) {
  const { t } = useTranslation();
  const state = useEmployeeAccountActions({ employeeId, selectedRow, t });
  const { account, feedback, accountForm, showCreate, showLink } = state;
  const isLinked = Boolean(account.userId);

  return (
    <div className="col-span-2 rounded-md border p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium">{t('login_status')}</p>
          <p className="text-sm text-muted-foreground">
            {isLinked
              ? `${t('has_account')}${account.name ? `: ${account.name}` : ''}`
              : t('no_account')}
          </p>
        </div>
        {isLinked && (
          <Button
            type="button"
            variant="destructive"
            onClick={state.handleUnlink}
            disabled={state.busy}
          >
            {t('unlink_user')}
          </Button>
        )}
      </div>

      {!isLinked && (
        <div className="flex flex-wrap gap-3 pt-3">
          <Button
            type="button"
            variant="outline"
            onClick={state.toggleLink}
            disabled={state.busy}
          >
            {t('link_user')}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => state.setShowCreate((value) => !value)}
            disabled={state.busy}
          >
            {t('create_account')}
          </Button>
        </div>
      )}

      {!isLinked && showLink && (
        <EmployeeLinkUserForm
          t={t}
          users={state.users}
          loading={state.usersLoading}
          value={state.selectedUserId}
          onChange={state.setSelectedUserId}
          onLink={state.handleLink}
          busy={state.busy}
        />
      )}

      {!isLinked && showCreate && (
        <Form {...accountForm}>
          <div>
            <EmployeeAccountForm form={accountForm} roles={state.roles} />
            <Button
              type="button"
              className="mt-3"
              variant="info"
              disabled={state.busy}
              onClick={accountForm.handleSubmit(state.handleCreate)}
            >
              {t('create_account')}
            </Button>
          </div>
        </Form>
      )}

      <div className="mt-3">
        <AccountFeedback feedback={feedback} />
      </div>
    </div>
  );
}

EmployeeAccountPanel.propTypes = {
  employeeId: PropTypes.number.isRequired,
  selectedRow: PropTypes.object.isRequired,
};

/**
 * Keeps the employee's current catalog visible even when the options request
 * fails. The list endpoint already returns the catalog name on each row.
 */
const withCurrentCatalogItem = (items, currentValue, currentName) => {
  if (currentValue == null || !currentName) return items;

  const exists = items.some((item) => String(item.id) === String(currentValue));
  return exists
    ? items
    : [{ id: currentValue, name: currentName, active: true }, ...items];
};

/** Catalog select (position/department): stores the catalog id as a number. */
function EmployeeCatalogSelectField({
  control,
  name,
  labelKey,
  placeholderKey,
  items,
  currentName,
}) {
  const { t } = useTranslation();
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => {
        const availableItems = withCurrentCatalogItem(
          items,
          field.value,
          currentName
        );

        return (
          <FormItem>
            <FormLabel htmlFor={name}>{t(labelKey)}*</FormLabel>
            <Select
              onValueChange={(value) => field.onChange(Number(value))}
              value={field.value != null ? String(field.value) : ''}
            >
              <FormControl>
                <SelectTrigger
                  id={name}
                  className={cn(
                    'w-full',
                    field.value == null && 'text-muted-foreground'
                  )}
                >
                  <SelectValue placeholder={t(placeholderKey)} />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                {selectableCatalogItems(availableItems, field.value).map(
                  (item) => (
                    <SelectItem key={item.id} value={String(item.id)}>
                      {item.name}
                    </SelectItem>
                  )
                )}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        );
      }}
    />
  );
}

EmployeeCatalogSelectField.propTypes = {
  control: PropTypes.object.isRequired,
  name: PropTypes.string.isRequired,
  labelKey: PropTypes.string.isRequired,
  placeholderKey: PropTypes.string.isRequired,
  items: PropTypes.array.isRequired,
  currentName: PropTypes.string,
};

/** Start date picker (dates before 1900 disabled). */
function EmployeeStartDateField({ control }) {
  const { t } = useTranslation();
  return (
    <FormField
      control={control}
      name="startDate"
      render={({ field }) => (
        <FormItem className="flex flex-col">
          <FormLabel>{t('start_date')}*</FormLabel>
          <Popover>
            <PopoverTrigger asChild>
              <FormControl>
                <Button
                  variant={'outline'}
                  className={cn(
                    'pl-3 text-left font-normal',
                    !field.value && 'text-muted-foreground'
                  )}
                >
                  {field.value ? (
                    format(field.value, 'PPP')
                  ) : (
                    <span>{t('pick_date')}</span>
                  )}
                  <CalendarIcon className="w-4 h-4 ml-auto opacity-50" />
                </Button>
              </FormControl>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={field.value}
                onSelect={field.onChange}
                disabled={(date) => date < new Date('1900-01-01')}
                initialFocus
              />
            </PopoverContent>
          </Popover>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

EmployeeStartDateField.propTypes = {
  control: PropTypes.object.isRequired,
};

/** Disabled text field for audit data (created/updated by). */
function EmployeeReadonlyTextField({ control, name, labelKey }) {
  const { t } = useTranslation();
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel htmlFor={name}>{t(labelKey)}</FormLabel>
          <FormControl>
            <Input
              id={name}
              name={name}
              disabled
              {...field}
              value={field.value ?? ''}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

EmployeeReadonlyTextField.propTypes = {
  control: PropTypes.object.isRequired,
  name: PropTypes.string.isRequired,
  labelKey: PropTypes.string.isRequired,
};

/** Disabled date display with calendar popover (created/updated on). */
function EmployeeReadonlyDateField({ control, name, labelKey }) {
  const { t } = useTranslation();
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className="flex flex-col flex-auto">
          <FormLabel htmlFor={name}>{t(labelKey)}</FormLabel>
          <Popover>
            <PopoverTrigger asChild>
              <FormControl>
                <Button
                  id={name}
                  disabled={true}
                  readOnly={true}
                  variant={'outline'}
                  className={cn(
                    'pl-3 text-left font-normal',
                    !field.value && 'text-muted-foreground'
                  )}
                >
                  {field.value && format(new Date(field.value), 'PPP')}
                  <CalendarIcon className="w-4 h-4 ml-auto opacity-50" />
                </Button>
              </FormControl>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={field.value ? new Date(field.value) : null}
                disabled={true}
              />
            </PopoverContent>
          </Popover>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

EmployeeReadonlyDateField.propTypes = {
  control: PropTypes.object.isRequired,
  name: PropTypes.string.isRequired,
  labelKey: PropTypes.string.isRequired,
};

/** Text fields rendered before the start-date picker. */
const TOP_TEXT_FIELDS = [
  {
    name: 'name',
    labelKey: 'name',
    placeholderKey: 'employee_name_placeholder',
    required: true,
  },
  {
    name: 'lastName',
    labelKey: 'last_name',
    placeholderKey: 'last_name_placeholder',
    required: true,
  },
  {
    name: 'dni',
    labelKey: 'dni',
    placeholderKey: 'dni_placeholder',
    required: true,
  },
  {
    name: 'email',
    labelKey: 'email',
    placeholderKey: 'employee_email_placeholder',
    type: 'email',
    required: true,
  },
  {
    name: 'phone',
    labelKey: 'phone',
    placeholderKey: 'employee_phone_placeholder',
    type: 'tel',
  },
  {
    name: 'address',
    labelKey: 'address',
    placeholderKey: 'employee_address_placeholder',
  },
];

/** Renders a list of text-field definitions in order. */
const renderTextFields = (form, defs) =>
  defs.map((def) => (
    <EmployeeTextField key={def.name} control={form.control} {...def} />
  ));

/** Read-only audit pair: created/updated by + created/updated on. */
function buildAuditPair({ form, nameKey, dateKey, byLabelKey, onLabelKey }) {
  return (
    <>
      <EmployeeReadonlyTextField
        control={form.control}
        name={nameKey}
        labelKey={byLabelKey}
      />
      <EmployeeReadonlyDateField
        control={form.control}
        name={dateKey}
        labelKey={onLabelKey}
      />
    </>
  );
}

/** Grid of dialog form fields in display order. */
function buildEmployeeFields({
  form,
  hasCreated,
  hasUpdated,
  positions,
  departments,
  employeeId,
  selectedRow,
}) {
  return (
    <div className="grid grid-cols-2 gap-6 py-4 auto-rows-auto">
      {renderTextFields(form, TOP_TEXT_FIELDS)}
      <EmployeeStartDateField control={form.control} />
      <EmployeeCatalogSelectField
        control={form.control}
        name="positionId"
        labelKey="position"
        placeholderKey="select_position"
        items={positions}
        currentName={selectedRow?.position}
      />
      <EmployeeCatalogSelectField
        control={form.control}
        name="departmentId"
        labelKey="department"
        placeholderKey="select_department"
        items={departments}
        currentName={selectedRow?.department}
      />
      <EmployeeSalaryField control={form.control} />
      <EmployeeSalaryTypeField control={form.control} />

      {/* Login status + account actions (edit only) */}
      {employeeId && (
        <EmployeeAccountPanel
          key={employeeId}
          employeeId={employeeId}
          selectedRow={selectedRow}
        />
      )}

      {/* Created By/On Fields */}
      {hasCreated &&
        buildAuditPair({
          form,
          nameKey: 'userEmployeeCreatedName',
          dateKey: 'createdOn',
          byLabelKey: 'created_by',
          onLabelKey: 'created_on',
        })}

      {/* Updated By/On Fields */}
      {hasUpdated &&
        buildAuditPair({
          form,
          nameKey: 'userEmployeeUpdatedName',
          dateKey: 'updatedOn',
          byLabelKey: 'updated_by',
          onLabelKey: 'updated_on',
        })}
    </div>
  );
}

/** Dialog header: users icon, action title and edit/add description. */
function buildDialogHeader({ t, actionDialog, employeeId }) {
  return (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2">
        <LuUsersRound className="inline mr-3 w-7 h-7" />
        {actionDialog}
      </DialogTitle>
      <DialogDescription>
        {employeeId ? t('edit_message') : t('add_message')}
      </DialogDescription>
    </DialogHeader>
  );
}

/** Dialog footer: cancel, delete (edit only) and save/update. */
function buildDialogFooter({ t, employeeId, handleDelete }) {
  return (
    <DialogFooter>
      <DialogClose asChild>
        <Button
          type="button"
          variant="secondary"
          className="flex-1 md:flex-initial md:w-24"
        >
          {t('cancel')}
        </Button>
      </DialogClose>

      {employeeId && (
        <Button
          type="button"
          variant="destructive"
          className="flex-1 md:flex-initial md:w-24"
          onClick={handleDelete}
        >
          {t('delete')}
        </Button>
      )}
      <Button
        type="submit"
        variant="info"
        className="flex-1 md:flex-initial md:w-24"
      >
        {employeeId ? t('update') : t('save')}
      </Button>
    </DialogFooter>
  );
}

/**
 * Dialog form state: reset from the selected row, dirty-field PATCH
 * payloads on edit.
 */
function useEmployeeDialogForm({
  openDialog,
  selectedRow,
  onSubmit,
  onDeleteById,
}) {
  const form = useForm({
    resolver: zodResolver(EmployeeSchema),
    defaultValues: getEmptyFormValues(),
  });
  const {
    formState: { dirtyFields },
  } = form;
  const employeeId = useMemo(() => selectedRow?.id ?? null, [selectedRow?.id]);

  // Actualiza todos los valores del formulario al cambiar `selectedRow`
  useEffect(() => {
    if (selectedRow?.id) {
      // Filtra y mapea solo los valores necesarios
      form.reset(mapRowToFormValues(selectedRow));
    }

    if (!openDialog) {
      form.reset(getEmptyFormValues());
    }
  }, [selectedRow, openDialog, form]);

  const handleSubmit = (data) => {
    if (employeeId) {
      // edit → send only changed fields (PATCH)
      const changes = pickDirty(data, dirtyFields);
      onSubmit({ id: employeeId, body: changes });
    } else {
      // create → send all fields (POST)
      onSubmit(data);
    }
  };

  const handleDelete = () => {
    if (selectedRow?.id) {
      onDeleteById(selectedRow.id);
    }
  };

  return { form, employeeId, handleSubmit, handleDelete };
}

export const EmployeesDialog = ({
  openDialog,
  onCloseDialog,
  selectedRow,
  onSubmit,
  onDeleteById,
  actionDialog,
}) => {
  const { t } = useTranslation();
  const { form, employeeId, handleSubmit, handleDelete } =
    useEmployeeDialogForm({ openDialog, selectedRow, onSubmit, onDeleteById });

  const { data: positionsData } = useGetPositionOptionsQuery();
  const { data: departmentsData } = useGetDepartmentOptionsQuery();
  const positions = positionsData?.data?.dataList ?? [];
  const departments = departmentsData?.data?.dataList ?? [];

  const hasCreated = selectedRow?.createdOn && employeeId;
  const hasUpdated = selectedRow?.updatedOn && employeeId;

  return (
    <Dialog open={openDialog} onOpenChange={onCloseDialog}>
      <DialogContent className="sm:max-w-[600px]">
        {buildDialogHeader({ t, actionDialog, employeeId })}
        <Form {...form}>
          <form
            method="post"
            action=""
            id="employee-form"
            noValidate
            onSubmit={form.handleSubmit(handleSubmit)}
            className="flex flex-col flex-wrap gap-5"
          >
            {buildEmployeeFields({
              form,
              hasCreated,
              hasUpdated,
              positions,
              departments,
              employeeId,
              selectedRow,
            })}
            {buildDialogFooter({ t, employeeId, handleDelete })}
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

EmployeesDialog.propTypes = {
  openDialog: PropTypes.bool.isRequired,
  onCloseDialog: PropTypes.func.isRequired,
  selectedRow: PropTypes.object,
  onSubmit: PropTypes.func.isRequired,
  onDeleteById: PropTypes.func.isRequired,
  actionDialog: PropTypes.string.isRequired,
};
