import { Router } from 'express';

export interface RestServiceRegistration {
  prefix: `/${string}`;
  router: Router;
}

export interface RestService {
  register(): RestServiceRegistration;
}
