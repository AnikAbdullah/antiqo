import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Product } from '../products/entities/product.entity';
import { Report } from '../reports/entities/report.entity';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';
import { ProductComment } from './entities/product-comment.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ProductComment, Product, Report])],
  controllers: [CommentsController],
  providers: [CommentsService],
})
export class CommentsModule {}
