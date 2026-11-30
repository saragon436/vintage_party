import { Injectable } from '@angular/core';
import { CanActivate, Router, UrlTree } from '@angular/router';
import { AuthenticationToken } from '../Servicios/autentication-token.service';

@Injectable({ providedIn: 'root' })
export class ReportsGuard implements CanActivate {
  constructor(private auth: AuthenticationToken, private router: Router) {}
  canActivate(): boolean | UrlTree {
    return this.auth.canViewReports() ? true : this.router.parseUrl('/dashboard');
  }
}
