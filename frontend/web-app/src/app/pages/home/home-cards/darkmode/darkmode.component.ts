import { Component, inject } from '@angular/core';
import { DarkModeService } from '../../../../core/services/dark-mode.service';

@Component({
    selector: 'app-darkmode',
  standalone: true,
    imports: [],
    templateUrl: './darkmode.component.html',
    styleUrl: './darkmode.component.css'
})
export class DarkmodeComponent {

  darkModeService: DarkModeService = inject(DarkModeService);

  toggleDarkMode() {
    console.log("working");

    this.darkModeService.updateDarkMode();
  }
}
