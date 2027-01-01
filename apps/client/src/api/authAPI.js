import Cookies from 'js-cookie';

import { axiosPublic } from '@/config/axios';

export function SignInApi(body) {
  return axiosPublic.post('/auth/signin', body);
}

export function SignUpApi(body) {
  return axiosPublic.post('/auth/signup', body);
}

export function RefreshTokenApi() {
  const csrfToken = Cookies.get('csrfToken');
  return axiosPublic.post(
    '/auth/refresh-token',
    {}, // body vacío (si no mandas nada)
    {
      withCredentials: true,
      headers: {
        'CSRF-Token': csrfToken,
      },
    }
  );
}
