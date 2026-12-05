import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES } from './image-storage.service';
import { ProductSearchService } from './product-search.service';
import { coded } from '../common/errors/error-codes';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { ReorderImagesDto } from './dto/reorder-images.dto';
import { SearchProductsDto } from './dto/search-products.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import {
  ApiData,
  ApiPage,
} from '../common/serialization/api-response.decorators';
import {
  DeletedResponse,
  RemovedResponse,
} from '../common/dto/common-responses.dto';
import {
  ProductCardResponse,
  ProductDetailResponse,
  ProductImageResponse,
  ProductResponse,
} from './dto/product-responses.dto';

type FileFilterCallback = (error: Error | null, acceptFile: boolean) => void;

const imageUpload = {
  storage: memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
  fileFilter: (
    _req: unknown,
    file: Express.Multer.File,
    cb: FileFilterCallback,
  ) => {
    if (!ALLOWED_IMAGE_TYPES.includes(file.mimetype)) {
      cb(
        new BadRequestException(
          coded('IMAGE_INVALID', 'Only JPEG, PNG and WebP images are allowed.'),
        ),
        false,
      );
      return;
    }
    cb(null, true);
  },
};

@ApiTags('Products')
@Controller('products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly search: ProductSearchService,
  ) {}

  @Roles(UserRole.SELLER)
  @ApiData(ProductResponse)
  @Post()
  create(@CurrentUser() current: AuthUser, @Body() dto: CreateProductDto) {
    return this.productsService.create(current.userId, dto);
  }

  @Public()
  @ApiPage(ProductCardResponse)
  @Get()
  findAll(@Query() query: SearchProductsDto) {
    return this.search.search(query);
  }

  @Public()
  @ApiData(ProductDetailResponse)
  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.productsService.findOne(id);
  }

  @Roles(UserRole.SELLER)
  @ApiData(ProductResponse)
  @Patch(':id')
  update(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProductDto,
  ) {
    return this.productsService.update(current.userId, id, dto);
  }

  @Roles(UserRole.SELLER)
  @ApiData(DeletedResponse)
  @Delete(':id')
  remove(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.productsService.remove(current.userId, id);
  }

  @Roles(UserRole.ADMIN)
  @ApiData(ProductResponse)
  @Patch(':id/hide')
  hide(@Param('id', ParseIntPipe) id: number) {
    return this.productsService.hide(id);
  }

  @Roles(UserRole.ADMIN)
  @ApiData(ProductResponse)
  @Patch(':id/restore')
  restore(@Param('id', ParseIntPipe) id: number) {
    return this.productsService.restore(id);
  }

  @Roles(UserRole.SELLER)
  @ApiData(ProductImageResponse)
  @Post(':id/images')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        image: { type: 'string', format: 'binary' },
      },
    },
  })
  @UseInterceptors(FileInterceptor('image', imageUpload))
  uploadImage(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.productsService.addImage(current.userId, id, file);
  }

  @Roles(UserRole.SELLER)
  @ApiData([ProductImageResponse])
  @Patch(':id/images/order')
  reorderImages(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReorderImagesDto,
  ) {
    return this.productsService.reorderImages(current.userId, id, dto.imageIds);
  }

  @Roles(UserRole.SELLER)
  @ApiData(RemovedResponse)
  @Delete(':id/images/:imageId')
  removeImage(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Param('imageId', ParseIntPipe) imageId: number,
  ) {
    return this.productsService.removeImage(current.userId, id, imageId);
  }
}
