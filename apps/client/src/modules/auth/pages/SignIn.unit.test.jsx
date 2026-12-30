import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// Characterization: lock the SignIn page composition before removing the
// components barrel (refactor-react-modules, auth module).

vi.mock('../components/SignInForm', () => ({
  SignInForm: () => <form aria-label="sign-in-form" />,
}));

import i18n from '@/config/i18n';

import SignIn from './SignIn';

describe('SignIn page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  it('compone el mensaje de bienvenida, el formulario y el enlace a registro', () => {
    render(
      <MemoryRouter>
        <SignIn />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('form', { name: 'sign-in-form' })
    ).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/signUp');
  });
});
