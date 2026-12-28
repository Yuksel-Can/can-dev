import { Component } from '@angular/core';
import { RouterModule } from '@angular/router';

@Component({
  selector: 'app-how-it-started',
  standalone: true,
  imports: [RouterModule],
  templateUrl: './how-it-started.component.html',
  styleUrl: './how-it-started.component.css'
})
export class HowItStartedComponent {

  headding: string = `Bir Kariyer Yolculuğu`
  how: string = `Meraklı bir başlangıçtan tutkulu bir geliştiriciye uzanan yolculuğum; iyi kodun biraz sanat, biraz bilim ve her şeyden önce gerçek problemlere çözüm üretmek olduğunu keşfederek devam ediyorum.`
  date: string = "1 Ağustos 2026"
}
