import { Component, OnInit } from '@angular/core';
import { ConfettiService } from '../../core/services/confetti.service';

@Component({
    selector: 'app-footer',
  standalone: true,
    imports: [],
    templateUrl: './footer.component.html',
    styleUrl: './footer.component.css'
})
export class FooterComponent implements OnInit{
  constructor(public ConfettiService: ConfettiService) { }
  ngOnInit(): void {
  }
}
